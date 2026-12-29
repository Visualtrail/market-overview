import { IndicatorState, median } from './indicators.js';

const BASELINE_BARS = 100;
const BASELINE_MIN = 20;
const MAX_BARS = 4000;

/** Hyperliquid candle -> numeric bar. `n` is the trade count, used to pick the fresher copy of a bar. */
export function toBar(c) {
  return { t: c.t, o: +c.o, h: +c.h, l: +c.l, c: +c.c, v: +c.v, n: c.n };
}

/** One instrument on one timeframe: its own candles and its own indicator state. */
export class CandleSeries {
  constructor(tf, params) {
    this.tf = tf;
    this.params = params;
    this.bars = [];
    this.status = 'loading'; // loading | ready | error
    this.version = 0; // bumps when history was rebuilt, so charts reload
    this.latest = null; // indicators including the forming bar
    this.closed = null; // indicators at the last closed bar
    this.atrBaseline = null; // median ATR % of the last 100 closed bars
  }

  get last() { return this.bars.at(-1) ?? null; }

  setParams(params) {
    this.params = params;
    this.rebuild();
  }

  /** Merge fetched history. For the same bar the copy with more trades is the later one. */
  merge(incoming) {
    const byTime = new Map(this.bars.map((b) => [b.t, b]));
    for (const b of incoming) {
      const have = byTime.get(b.t);
      if (!have || b.n >= have.n) byTime.set(b.t, b);
    }
    this.bars = [...byTime.values()].sort((a, b) => a.t - b.t);
    this.rebuild();
  }

  rebuild() {
    this.state = new IndicatorState(this.params);
    this.closed = null;
    this.atrHistory = [];
    for (let i = 0; i < this.bars.length - 1; i++) this.#commit(this.bars[i]);
    this.atrBaseline = this.#baseline();
    this.latest = this.last ? this.state.peek(this.last) : null;
    this.version += 1;
  }

  /** Apply a live candle. Returns 'tick', 'new', 'ignored', or 'gap' when bars are missing in between. */
  update(bar) {
    const last = this.last;
    if (!last) return 'gap';
    if (bar.t === last.t) {
      if (bar.n < last.n) return 'ignored';
      this.bars[this.bars.length - 1] = bar;
      this.latest = this.state.peek(bar);
      return 'tick';
    }
    if (bar.t > last.t) {
      if (bar.t !== last.t + this.tf.ms) return 'gap';
      this.#commit(last);
      this.atrBaseline = this.#baseline();
      this.bars.push(bar);
      if (this.bars.length > MAX_BARS) this.bars.splice(0, 1000);
      this.latest = this.state.peek(bar);
      return 'new';
    }
    // A late trade for the bar that just closed: correct it and recompute.
    const i = this.bars.length - 2;
    if (i >= 0 && this.bars[i].t === bar.t && bar.n > this.bars[i].n) {
      this.bars[i] = bar;
      this.rebuild();
      return 'tick';
    }
    return 'ignored';
  }

  #commit(bar) {
    this.closed = this.state.push(bar);
    if (this.closed.atrPct != null) {
      this.atrHistory.push(this.closed.atrPct);
      if (this.atrHistory.length > BASELINE_BARS) this.atrHistory.shift();
    }
  }

  #baseline() {
    return this.atrHistory.length >= BASELINE_MIN ? median(this.atrHistory) : null;
  }
}
