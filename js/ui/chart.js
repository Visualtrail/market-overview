import {
  CandlestickSeries, createChart, CrosshairMode, HistogramSeries, LineSeries, LineStyle, TickMarkType,
} from '../../vendor/lightweight-charts.standalone.production.mjs';
import { dateTime, hhmm, num } from '../format.js';
import { IndicatorState } from '../indicators.js';
import { Binder } from './dom.js';

const THEMES = {
  dark: { up: '#2fbf8a', down: '#f2607a', ema: ['#3987e5', '#c98500', '#d55181'], text: '#a3a9cc', grid: '#20254433', line: '#2b3158', accent: '#8d7bff', level: '#a0a4b0' },
  light: { up: '#15906a', down: '#d63a57', ema: ['#2a78d6', '#a86f00', '#d0407c'], text: '#555c7c', grid: '#e9ebf5', line: '#cfd4e8', accent: '#5a48d6', level: '#767b88' },
};
const quiet = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };

export class PriceChart {
  constructor(root, inst, tf, pane, app, decimals) {
    Object.assign(this, { inst, app, decimals });
    const s = app.settings;
    const C = this.colors = THEMES[s.theme];
    root.innerHTML = `<div class="legend"><span data-k="ohlc"></span>${s.emaPeriods.map((p, i) => `<span><i class="key e${i}"></i>EMA ${p} <b data-k="e${i}"></b></span>`).join('')}<span data-k="sub"></span></div><div class="canvas"></div>`;
    this.b = new Binder(root);
    this.box = root.querySelector('.canvas');
    const daily = () => this.tf === '1d';
    const zone = () => (daily() ? 'UTC' : s.timezone); // a daily bar is a UTC day, so it keeps its UTC date
    this.chart = createChart(this.box, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: C.text, fontFamily: getComputedStyle(document.body).fontFamily, panes: { separatorColor: C.line } },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: C.line },
      localization: {
        timeFormatter: (t) => dateTime(t * 1000, zone(), daily()
          ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
          : { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
      },
      timeScale: {
        borderColor: C.line, timeVisible: true, rightOffset: 4,
        tickMarkFormatter: (t, type) => {
          const ms = t * 1000;
          if (type === TickMarkType.Year) return dateTime(ms, zone(), { year: 'numeric' });
          if (type === TickMarkType.Month) return dateTime(ms, zone(), { month: 'short' });
          if (type === TickMarkType.DayOfMonth) return dateTime(ms, zone(), { day: 'numeric', month: 'short' });
          return hhmm(ms, zone());
        },
      },
    });
    this.lines = {};
    const fmt = { type: 'price', precision: decimals, minMove: 10 ** -decimals };
    this.candles = this.chart.addSeries(CandlestickSeries, { upColor: C.up, downColor: C.down, borderVisible: false, wickUpColor: C.up, wickDownColor: C.down, priceFormat: fmt, autoscaleInfoProvider: (base) => this.#withLevels(base()) });
    this.emas = C.ema.map((color) => this.chart.addSeries(LineSeries, { color, lineWidth: 2, priceFormat: fmt, ...quiet }));
    this.sub = [];
    this.chart.subscribeCrosshairMove((p) => {
      this.hover = p.time ?? null;
      this.#legend();
    });
    this.show(tf, pane);
  }

  show(tf, pane) {
    const C = this.colors;
    this.tf = tf;
    this.pane = pane;
    for (const x of this.sub) this.chart.removeSeries(x);
    const d = this.decimals + 1;
    const add = (type, o) => this.chart.addSeries(type, { priceFormat: { type: 'price', precision: d, minMove: 10 ** -d }, ...quiet, ...o }, 1);
    if (pane === 'atr') this.sub = [add(LineSeries, { color: C.accent, lineWidth: 2, lastValueVisible: true })];
    if (pane === 'rsi') {
      const r = add(LineSeries, { color: C.accent, lineWidth: 2, lastValueVisible: true, priceFormat: { type: 'price', precision: 1, minMove: 0.1 } });
      for (const price of [30, 70]) r.createPriceLine({ price, color: C.text, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
      this.sub = [r];
    }
    if (pane === 'macd') this.sub = [add(HistogramSeries, {}), add(LineSeries, { color: C.ema[0], lineWidth: 2 }), add(LineSeries, { color: C.ema[2], lineWidth: 2 })];
    const panes = this.chart.panes();
    panes[0]?.setStretchFactor(3);
    panes[1]?.setStretchFactor(1);
    this.#load();
    this.chart.priceScale('right').applyOptions({ autoScale: true });
    const n = this.points.size;
    this.chart.timeScale().setVisibleLogicalRange({ from: n - Math.max(60, Math.min(160, this.box.clientWidth / 7)), to: n + 4 });
  }

  get series() { return this.inst.series[this.tf]; }

  #subValues({ i }) {
    if (this.pane === 'atr') return [i.atr];
    if (this.pane === 'rsi') return [i.rsi];
    return [i.hist, i.macd, i.signal];
  }
  #point(time, value, k) {
    const C = this.colors;
    if (value == null) return { time };
    return this.pane === 'macd' && k === 0 ? { time, value, color: value >= 0 ? `${C.up}99` : `${C.down}99` } : { time, value };
  }

  /** Full load: indicators for every bar, from the same code that computes the live values. */
  #load() {
    const s = this.series;
    this.version = s.version;
    this.points = new Map();
    const st = new IndicatorState(this.app.settings);
    s.bars.forEach((b, k) => this.points.set(b.t / 1000, { b, i: k < s.bars.length - 1 ? st.push(b) : st.peek(b) }));
    const all = [...this.points];
    this.lastTime = all.at(-1)?.[0] ?? null;
    this.candles.setData(all.map(([time, { b }]) => ({ time, open: b.o, high: b.h, low: b.l, close: b.c })));
    this.emas.forEach((x, k) => x.setData(all.map(([time, p]) => (p.i.ema[k] == null ? { time } : { time, value: p.i.ema[k] }))));
    const subs = all.map(([time, p]) => [time, this.#subValues(p)]);
    this.sub.forEach((x, k) => x.setData(subs.map(([time, v]) => this.#point(time, v[k], k))));
    this.#legend();
  }

  #put(b, i) {
    const time = b.t / 1000;
    this.points.set(time, { b, i });
    this.lastTime = time;
    this.candles.update({ time, open: b.o, high: b.h, low: b.l, close: b.c });
    this.emas.forEach((x, k) => { if (i.ema[k] != null) x.update({ time, value: i.ema[k] }); });
    const v = this.#subValues({ i });
    this.sub.forEach((x, k) => { if (v[k] != null) x.update(this.#point(time, v[k], k)); });
  }

  update(daily) {
    const C = this.colors;
    const s = this.series;
    const last = s.last;
    if (!last) return;
    const time = last.t / 1000;
    const step = s.tf.ms / 1000;
    if (s.version !== this.version || (time !== this.lastTime && time !== this.lastTime + step)) this.#load();
    else {
      if (time > this.lastTime) this.#put(s.bars.at(-2), s.closed); // final values of the bar that just closed
      this.#put(last, s.latest);
      this.#legend();
    }
    this.#level('PDH', daily.pdh, C.level, LineStyle.Solid);
    this.#level('PDL', daily.pdl, C.level, LineStyle.Solid);
    this.#level('Day open', daily.open, C.level, LineStyle.LargeDashed);
  }

  /** Stretch the automatic price scale so the daily levels are always in view. */
  #withLevels(info) {
    if (!info?.priceRange) return info;
    const prices = Object.values(this.lines).map((l) => l.price);
    const { minValue, maxValue } = info.priceRange;
    return { ...info, priceRange: { minValue: Math.min(minValue, ...prices), maxValue: Math.max(maxValue, ...prices) } };
  }

  #level(title, price, color, lineStyle) {
    const have = this.lines[title];
    if (have?.price === price) return;
    if (have) this.candles.removePriceLine(have.line);
    delete this.lines[title];
    if (price != null) this.lines[title] = { price, line: this.candles.createPriceLine({ price, title, color, lineWidth: 1, lineStyle, axisLabelVisible: true }) };
  }

  #legend() {
    const p = this.points?.get(this.hover ?? this.lastTime);
    if (!p) return;
    const f = (v) => num(v, this.decimals);
    this.b.set('ohlc', `O ${f(p.b.o)}  H ${f(p.b.h)}  L ${f(p.b.l)}  C ${f(p.b.c)}`, p.b.c >= p.b.o ? 'up' : 'down');
    p.i.ema.forEach((v, k) => this.b.set(`e${k}`, f(v)));
    const d = this.decimals + 1;
    const s = this.app.settings;
    this.b.set('sub', this.pane === 'atr' ? `ATR ${s.atrPeriod}: ${num(p.i.atr, Math.max(2, d))}` : this.pane === 'rsi' ? `RSI ${s.rsiPeriod}: ${num(p.i.rsi, 1)}`
      : `MACD ${num(p.i.macd, d)}  Signal ${num(p.i.signal, d)}  Histogram ${num(p.i.hist, d)}`);
  }

  get visibleRange() { return this.chart.timeScale().getVisibleLogicalRange(); }
  set visibleRange(r) { if (r) this.chart.timeScale().setVisibleLogicalRange(r); }

  destroy() { this.chart.remove(); }
}
