import { REST_URL, WS_URL } from './config.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** POST to the info endpoint. Rate limits and network or server errors are retried with a growing delay. */
export async function info(body, { tries = 6, onRetry } = {}) {
  for (let attempt = 1; ; attempt++) {
    let error;
    let retry = true;
    try {
      const res = await fetch(REST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return await res.json();
      retry = res.status === 429 || res.status >= 500;
      error = new Error(res.status === 429 ? 'Hyperliquid rate limit reached' : `Hyperliquid answered with HTTP ${res.status}`);
    } catch (e) {
      error = new Error(e.name === 'TimeoutError' ? 'Hyperliquid did not answer in 20 seconds' : `Cannot reach Hyperliquid (${e.message})`);
    }
    if (!retry || attempt >= tries) throw error;
    onRetry?.(error);
    await sleep(Math.min(20_000, 1500 * 2 ** (attempt - 1)) * (0.8 + Math.random() * 0.4));
  }
}

export const fetchCandles = (coin, interval, startTime, endTime, opts) =>
  info({ type: 'candleSnapshot', req: { coin, interval, startTime, endTime } }, opts);

const PING_MS = 30_000;
const SILENCE_MS = 20_000;
const CONNECT_MS = 15_000;

/**
 * One WebSocket for the whole app. It resubscribes after every reconnect and replaces a connection
 * that is open but silent, which is what a browser shows after the PC slept or changed network.
 */
export class HyperliquidSocket {
  #ws = null;
  #timer = null;
  #since = 0;
  #pinged = 0;

  constructor({ onMessage, onStatus, url = WS_URL }) {
    Object.assign(this, { onMessage, onStatus, url });
    this.subscriptions = [];
    this.status = 'closed'; // closed | connecting | open
    this.attempt = 0;
    this.nextRetryAt = null;
    this.connects = 0;
    setInterval(() => this.#watch(), 5000);
    globalThis.addEventListener?.('online', () => { if (this.subscriptions.length) this.reconnect(); });
    globalThis.addEventListener?.('offline', () => this.#drop());
  }

  subscribe(list) {
    this.subscriptions.push(...list);
    if (this.status === 'open') for (const s of list) this.#send({ method: 'subscribe', subscription: s });
    else this.connect();
  }

  connect() {
    if (this.#ws) return; // never a second connection
    clearTimeout(this.#timer);
    this.nextRetryAt = null;
    this.#since = Date.now();
    const ws = new WebSocket(this.url);
    this.#ws = ws;
    this.#set('connecting');
    ws.onopen = () => {
      if (ws !== this.#ws) return;
      this.#since = this.#pinged = Date.now();
      this.connects += 1;
      for (const s of this.subscriptions) this.#send({ method: 'subscribe', subscription: s });
      this.#set('open');
    };
    ws.onmessage = (e) => {
      if (ws !== this.#ws) return;
      this.#since = Date.now();
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.channel !== 'pong' && m.channel !== 'subscriptionResponse') {
        this.attempt = 0; // data flows, so the next failure starts from a short delay
        this.onMessage(m);
      }
    };
    ws.onclose = () => { if (ws === this.#ws) this.#drop(); };
  }

  reconnect() {
    this.#detach();
    this.connect();
  }

  #send(o) { this.#ws?.send(JSON.stringify(o)); }

  #set(status) {
    this.status = status;
    this.onStatus(status);
  }

  #detach() {
    const ws = this.#ws;
    this.#ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = null;
      ws.close();
    }
  }

  #drop() {
    this.#detach();
    clearTimeout(this.#timer);
    if (!this.subscriptions.length) return;
    const delay = Math.min(30_000, 1000 * 2 ** this.attempt);
    this.attempt += 1;
    this.nextRetryAt = Date.now() + delay;
    this.#timer = setTimeout(() => this.connect(), delay);
    this.#set('closed');
  }

  #watch() {
    if (!this.#ws) return;
    const now = Date.now();
    const quiet = now - this.#since;
    if (quiet > (this.status === 'connecting' ? CONNECT_MS : SILENCE_MS)) this.#drop();
    else if (this.status === 'open' && now - this.#pinged > PING_MS) {
      this.#pinged = now;
      this.#send({ method: 'ping' });
    }
  }
}
