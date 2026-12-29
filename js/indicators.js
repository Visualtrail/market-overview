/**
 * Incremental indicators. Closed bars are pushed once; the forming bar is evaluated with peek(),
 * which costs O(1) and changes nothing. The result equals a full recalculation on every tick.
 */

/** Moving average seeded with the SMA of its first `period` values. EMA: 2/(p+1). Wilder RMA: 1/p. */
export class Smoother {
  constructor(period, alpha) {
    this.period = period;
    this.alpha = alpha;
    this.count = 0;
    this.sum = 0;
    this.value = null;
  }
  static ema(period) { return new Smoother(period, 2 / (period + 1)); }
  static rma(period) { return new Smoother(period, 1 / period); }

  peek(x) {
    if (this.count + 1 < this.period) return null;
    if (this.count + 1 === this.period) return (this.sum + x) / this.period;
    return this.value + this.alpha * (x - this.value);
  }
  push(x) {
    this.value = this.peek(x);
    this.count += 1;
    if (this.count < this.period) this.sum += x;
    return this.value;
  }
}

export function trueRange(bar, prevClose) {
  if (prevClose == null) return bar.h - bar.l;
  return Math.max(bar.h - bar.l, Math.abs(bar.h - prevClose), Math.abs(bar.l - prevClose));
}

export class IndicatorState {
  /** @param p {emaPeriods:number[3], rsiPeriod, atrPeriod, macdFast, macdSlow, macdSignal} */
  constructor(p) {
    this.emas = p.emaPeriods.map((n) => Smoother.ema(n));
    this.gain = Smoother.rma(p.rsiPeriod);
    this.loss = Smoother.rma(p.rsiPeriod);
    this.atr = Smoother.rma(p.atrPeriod);
    this.fast = Smoother.ema(p.macdFast);
    this.slow = Smoother.ema(p.macdSlow);
    this.signal = Smoother.ema(p.macdSignal);
    this.prevClose = null;
  }

  peek(bar) { return this.#step(bar, 'peek'); }

  push(bar) {
    const out = this.#step(bar, 'push');
    this.prevClose = bar.c;
    return out;
  }

  #step(bar, op) {
    const ema = this.emas.map((e) => e[op](bar.c));
    const atr = this.atr[op](trueRange(bar, this.prevClose));

    let rsi = null;
    if (this.prevClose != null) {
      const d = bar.c - this.prevClose;
      const g = this.gain[op](Math.max(d, 0));
      const l = this.loss[op](Math.max(-d, 0));
      if (g != null) rsi = g + l === 0 ? 50 : (100 * g) / (g + l);
    }

    const f = this.fast[op](bar.c);
    const s = this.slow[op](bar.c);
    const macd = f == null || s == null ? null : f - s;
    const signal = macd == null ? null : this.signal[op](macd);
    const hist = signal == null ? null : macd - signal;

    return { ema, rsi, atr, atrPct: atr == null || !bar.c ? null : (atr / bar.c) * 100, macd, signal, hist };
  }
}

export function median(values) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
