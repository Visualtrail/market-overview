import { HISTORY_BARS, INSTRUMENTS, STALE_AFTER_MS, TIMEFRAMES, TF_BY_ID } from './config.js';
import { readBars, writeBars } from './cache.js';
import { discoverMarkets } from './discovery.js';
import { fetchCandles, HyperliquidSocket } from './hyperliquid.js';
import { CandleSeries, toBar } from './series.js';

const PARALLEL = 4;
const RETRY_MS = 30_000;

/** Owns all market state: discovery, history, live updates and health. The UI only reads from it. */
export class MarketData {
  constructor(settings, onChange) {
    this.onChange = onChange;
    this.discovery = { status: 'loading', error: null };
    this.rest = { error: null, lastOk: null };
    this.lastUpdate = null;
    this.firstUpdate = null;
    this.queue = [];
    this.running = 0;
    this.byCoin = new Map();
    this.instruments = INSTRUMENTS.map((def) => ({
      ...def,
      market: null, reason: null, price: null, ctx: null, lastMessage: null, lastCandle: null,
      series: Object.fromEntries(TIMEFRAMES.map((tf) => [tf.id, new CandleSeries(tf, settings)])),
    }));
    this.socket = new HyperliquidSocket({
      onMessage: (m) => this.#onMessage(m),
      onStatus: (s) => {
        if (s === 'open' && this.socket.connects > 1) this.#resync();
        this.onChange();
      },
    });
  }

  get(key) { return this.instruments.find((i) => i.key === key); }

  setParams(settings) {
    for (const i of this.instruments) for (const s of Object.values(i.series)) s.setParams(settings);
    this.onChange();
  }

  #restOptions = { onRetry: (e) => { this.rest.error = e.message; this.onChange(); } };
  #restOk() { this.rest = { error: null, lastOk: Date.now() }; }

  async start() {
    let found;
    try {
      found = await discoverMarkets(this.#restOptions);
    } catch (e) {
      this.discovery = { status: 'error', error: e.message };
      this.onChange();
      setTimeout(() => this.start(), RETRY_MS);
      return;
    }
    this.#restOk();
    this.discovery = { status: 'ready', error: null };
    const live = [];
    for (const inst of this.instruments) {
      Object.assign(inst, { reason: null }, found[inst.key]);
      if (inst.market) {
        this.byCoin.set(inst.market.coin, inst);
        live.push(inst);
      }
    }
    this.onChange();
    // Subscribe before loading history, so no bar can fall between the two.
    this.socket.subscribe(live.flatMap((inst) => [
      { type: 'activeAssetCtx', coin: inst.market.coin },
      ...TIMEFRAMES.map((tf) => ({ type: 'candle', coin: inst.market.coin, interval: tf.id })),
    ]));
    for (const id of ['1d', '1h', '4h', '15m', '5m']) for (const inst of live) this.#load(inst, id);
  }

  /** Queue a history request. One request per series at a time. */
  #load(inst, tfId) {
    const s = inst.series[tfId];
    if (s.pending) return;
    s.pending = true;
    this.queue.push({ inst, s });
    this.#drain();
  }

  #drain() {
    while (this.running < PARALLEL && this.queue.length) {
      const job = this.queue.shift();
      this.running += 1;
      this.#fetch(job).finally(() => {
        this.running -= 1;
        this.#drain();
      });
    }
  }

  async #fetch({ inst, s }) {
    const { coin } = inst.market;
    const id = `${coin}|${s.tf.id}`;
    const now = Date.now();
    const oldest = now - HISTORY_BARS * s.tf.ms;
    try {
      const cached = s.bars.length ? [] : (await readBars(id)) ?? [];
      const known = s.last ?? cached.at(-1);
      // Known bars are reused. The last two are requested again because they may not have been final.
      const start = known && known.t > oldest ? known.t - 2 * s.tf.ms : oldest;
      const fresh = (await fetchCandles(coin, s.tf.id, start, now + s.tf.ms, this.#restOptions)).map(toBar);
      this.#restOk();
      if (!fresh.length && !cached.length && !s.bars.length) throw new Error('Hyperliquid returned no candles');
      const usable = start === oldest ? [] : cached;
      s.merge([...usable, ...fresh]);
      s.status = 'ready';
      s.error = null;
      // No trade arrived since this request started, so its last close is the newest price.
      if ((inst.lastCandle ?? 0) < now) inst.price = s.last.c;
      writeBars(id, s.bars.slice(-HISTORY_BARS));
    } catch (e) {
      s.status = 'error';
      s.error = e.message;
      this.rest.error = e.message;
      setTimeout(() => this.#load(inst, s.tf.id), RETRY_MS);
    }
    s.pending = false;
    this.onChange();
  }

  /**
   * After a reconnect. A live candle carries the full bar, so a bar that is still forming repairs
   * itself on the next trade. Only series whose bar ended while we were offline need a request,
   * plus 5M, which brings the current price without waiting for a trade.
   */
  #resync() {
    const now = Date.now();
    for (const inst of this.byCoin.values()) {
      for (const s of Object.values(inst.series)) if (s.tf.id === '5m' || !s.last || s.last.t + s.tf.ms <= now) this.#load(inst, s.tf.id);
    }
  }

  #onMessage({ channel, data }) {
    if (channel === 'error') {
      console.error('Hyperliquid WebSocket:', data);
      return;
    }
    if (channel !== 'candle' && channel !== 'activeAssetCtx') return;
    const inst = this.byCoin.get(channel === 'candle' ? data.s : data.coin);
    if (!inst) return;
    const now = Date.now();
    this.lastUpdate = inst.lastMessage = now;
    this.firstUpdate ??= now;

    if (channel === 'activeAssetCtx') {
      const c = data.ctx;
      const n = (v) => (v == null ? null : +v);
      inst.ctx = { prevDayPx: n(c.prevDayPx), markPx: n(c.markPx), oraclePx: n(c.oraclePx), funding: n(c.funding), volume: n(c.dayNtlVlm) };
    } else if (TF_BY_ID[data.i]) {
      inst.lastCandle = now;
      const s = inst.series[data.i];
      const bar = toBar(data);
      const result = s.update(bar);
      if (result !== 'ignored') inst.price = bar.c;
      if (result === 'gap') this.#load(inst, data.i);
      if (result === 'new') writeBars(`${data.s}|${data.i}`, s.bars.slice(-HISTORY_BARS));
    }
    this.onChange();
  }

  isStale(inst, now = Date.now()) {
    return this.socket.status !== 'open' || inst.lastMessage == null || now - inst.lastMessage > STALE_AFTER_MS;
  }

  health(now = Date.now()) {
    const tradable = this.instruments.filter((i) => i.market);
    const stale = tradable.filter((i) => this.isStale(i, now));
    const all = tradable.flatMap((i) => Object.values(i.series));
    return {
      live: tradable.length > 0 && stale.length === 0,
      // While first messages are still arriving the app is connecting, not stale.
      everLive: tradable.some((i) => i.lastMessage != null)
        && (tradable.every((i) => i.lastMessage != null) || now - this.firstUpdate > STALE_AFTER_MS),
      stale,
      unavailable: this.discovery.status === 'ready' ? this.instruments.filter((i) => !i.market) : [],
      loaded: all.filter((s) => s.status === 'ready').length,
      total: all.length,
      failed: all.filter((s) => s.status === 'error').length,
      socket: this.socket,
    };
  }
}
