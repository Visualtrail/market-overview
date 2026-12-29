import assert from 'node:assert/strict';
import test from 'node:test';
import { atrDistance, biasReasons, classifyTrend, dailyStats, marketBias, volatility } from '../js/analysis.js';
import { DAY_MS, INSTRUMENTS, TF_BY_ID, TIMEFRAMES } from '../js/config.js';
import { candidates, flattenMetas } from '../js/discovery.js';
import { autoDecimals } from '../js/format.js';
import { IndicatorState, trueRange } from '../js/indicators.js';
import { CandleSeries } from '../js/series.js';
import { DEFAULTS, validate } from '../js/settings.js';
import { refAtr, refEma, refMacd, refRsi } from './reference.mjs';

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function walk(n, ms, start = 100, vol = 1) {
  const out = [];
  let c = start;
  for (let i = 0; i < n; i++) {
    const o = c + (rnd() - 0.5) * vol * 0.4; // opens gap from the previous close, so all TR branches are used
    c = o + (rnd() - 0.5) * vol * 2;
    out.push({ t: i * ms, o, c, h: Math.max(o, c) + rnd() * vol, l: Math.min(o, c) - rnd() * vol, v: 1, n: 10 });
  }
  return out;
}
const near = (a, b, msg) => (b == null ? assert.equal(a, null, msg) : assert.ok(Math.abs(a - b) < 1e-8, `${msg}: ${a} vs ${b}`));

test('true range uses all three branches', () => {
  assert.equal(trueRange({ h: 12, l: 10 }, 11), 2);
  assert.equal(trueRange({ h: 15, l: 14 }, 10), 5);
  assert.equal(trueRange({ h: 8, l: 7 }, 10), 3);
});

test('every indicator matches the reference on every bar, warm-up included', () => {
  const bars = walk(400, 1);
  const x = bars.map((b) => b.c);
  const st = new IndicatorState(DEFAULTS);
  const atr = refAtr(bars, 14), rsi = refRsi(x, 14), macd = refMacd(x, 12, 26, 9);
  const emas = [20, 50, 200].map((p) => refEma(x, p));
  bars.forEach((b, i) => {
    const peeked = st.peek(b);
    const r = st.push(b);
    assert.deepEqual(peeked, r);
    near(r.atr, atr[i], `atr ${i}`);
    near(r.rsi, rsi[i], `rsi ${i}`);
    near(r.macd, macd.line[i], `macd ${i}`);
    near(r.signal, macd.signal[i], `signal ${i}`);
    emas.forEach((e, k) => near(r.ema[k], e[i], `ema${k} ${i}`));
    if (r.atr != null) near(r.atrPct, (atr[i] / b.c) * 100, 'atr%');
  });
});

test('live ticks and new bars equal a full recalculation', () => {
  const bars = walk(300, 300_000);
  const s = new CandleSeries(TF_BY_ID['5m'], DEFAULTS);
  s.merge(bars.slice(0, 250));
  for (const b of bars.slice(250)) {
    for (let k = 1; k <= 3; k++) s.update({ ...b, h: b.o + ((b.h - b.o) * k) / 3, c: b.o + ((b.c - b.o) * k) / 3, n: k });
    s.update(b);
    const upTo = bars.filter((q) => q.t <= b.t);
    near(s.latest.atr, refAtr(upTo, 14).at(-1), 'live atr');
    near(s.latest.rsi, refRsi(upTo.map((q) => q.c), 14).at(-1), 'live rsi');
  }
  assert.equal(s.version, 1, 'no rebuild was needed');
});

test('gaps, outdated copies and late corrections', () => {
  const bars = walk(60, 300_000);
  const s = new CandleSeries(TF_BY_ID['5m'], DEFAULTS);
  assert.equal(s.update(bars[0]), 'gap');
  s.merge(bars.slice(0, 40));
  assert.equal(s.update(bars[42]), 'gap');
  assert.equal(s.bars.length, 40, 'a bar after a gap is not applied');
  assert.equal(s.update({ ...bars[39], n: 3 }), 'ignored');
  s.merge(bars.slice(38, 43));
  assert.equal(s.bars.length, 43);
  const late = { ...bars[41], h: bars[41].h + 5, n: 11 };
  assert.equal(s.update(late), 'tick');
  const truth = bars.slice(0, 43);
  truth[41] = late;
  near(s.latest.atr, refAtr(truth, 14).at(-1), 'atr after late correction');
});

test('the five timeframes hold independent ATR values', () => {
  const vals = TIMEFRAMES.map((tf, i) => {
    const s = new CandleSeries(tf, DEFAULTS);
    s.merge(walk(200, tf.ms, 1000, 2 ** i));
    return s.latest.atr;
  });
  for (let i = 1; i < 5; i++) assert.ok(vals[i] > vals[i - 1] * 1.4);
});

test('too little history gives no value, never a made-up one', () => {
  const s = new CandleSeries(TF_BY_ID['1d'], DEFAULTS);
  s.merge(walk(13, DAY_MS));
  assert.equal(s.latest.atr, null);
  assert.equal(s.latest.rsi, null);
  assert.deepEqual(s.latest.ema, [null, null, null]);
  assert.equal(volatility(null, null), null);
});

test('daily statistics', () => {
  const s = new CandleSeries(TF_BY_ID['1d'], DEFAULTS);
  const b = (d, o, h, l, c) => ({ t: d * DAY_MS, o, h, l, c, v: 1, n: 1 });
  s.merge([b(9, 90, 95, 85, 94), b(10, 94, 120, 80, 100), b(11, 100, 110, 90, 105)]);
  const d = dailyStats(s, 105, 11 * DAY_MS + 5000);
  assert.deepEqual([d.open, d.high, d.low, d.pdh, d.pdl, d.pdc], [100, 110, 90, 120, 80, 100]);
  assert.deepEqual([d.change, d.changePct, d.range, d.position, d.fromOpen], [5, 5, 20, 75, 5]);
  near(d.toPdh, (15 / 105) * 100, 'to PDH');
  near(d.toLow, (-15 / 105) * 100, 'to low');
  const next = dailyStats(s, 105, 12 * DAY_MS + 1); // new day without a trade yet
  assert.deepEqual([next.open, next.high, next.pdh, next.pdc], [null, null, 110, 105]);
});

test('trend, volatility and ATR distance', () => {
  assert.equal(classifyTrend(10, 9, 8), 'BULLISH');
  assert.equal(classifyTrend(7, 8, 9), 'BEARISH');
  assert.equal(classifyTrend(8.5, 9, 8), 'NEUTRAL');
  assert.deepEqual([0.7, 1, 1.3].map((x) => volatility(x, 1).label), ['LOW', 'NORMAL', 'HIGH']);
  assert.deepEqual(atrDistance(10, 1.5, 200), { distance: 15, pct: 7.5, upper: 215, lower: 185 });
});

test('bias: contributions add up, extremes and missing data behave', () => {
  const ind = (dir) => ({ ema: dir > 0 ? [9, 8, 7] : [11, 12, 13], rsi: dir > 0 ? 60 : 40, macd: dir, signal: 0 });
  const set = (f) => Object.fromEntries(TIMEFRAMES.map((t) => [t.id, { latest: f(t.id) }]));
  const bull = marketBias(set(() => ind(1)), 10, DEFAULTS);
  assert.deepEqual([bull.label, bull.bull, bull.bear], ['LONG BIAS', 100, 0]);
  assert.equal(marketBias(set(() => ind(-1)), 10, DEFAULTS).label, 'SHORT BIAS');
  const mixed = marketBias(set((id) => ind(id === '1d' ? 1 : -1)), 10, DEFAULTS);
  near(mixed.bull, 35, 'only 1D bullish');
  near(mixed.rows.reduce((a, r) => a + r.contribution, 0), mixed.bull, 'sum');
  assert.equal(biasReasons(mixed)[0].tf, '1D');
  const part = marketBias(set((id) => (id === '1d' ? null : ind(1))), 10, DEFAULTS);
  assert.equal(part.complete, false);
  near(part.bull, 100, 'weights rescaled');
  assert.equal(marketBias(set(() => null), 10, DEFAULTS).label, null);
});

test('discovery: HIP-3 names, delisted markets, look-alikes and Brent fallback', () => {
  const uni = (...a) => ({ universe: a.map(([name, isDelisted]) => ({ name, isDelisted, szDecimals: 2 })) });
  const mk = flattenMetas([uni(['BTC'], ['SPX']), uni(['xyz:GOLD'], ['xyz:BRENTOIL'], ['xyz:CL', true]), uni(['flx:GOLD'], ['flx:SILVER', true])]);
  const pick = (k, v) => candidates(INSTRUMENTS.find((i) => i.key === k), mk, v)[0];
  assert.equal(pick('BTC').coin, 'BTC');
  assert.equal(pick('GOLD', { 'xyz:GOLD': 1, 'flx:GOLD': 9 }).coin, 'flx:GOLD');
  assert.equal(pick('SP500'), undefined, 'SPX memecoin is not the S&P 500');
  assert.equal(pick('SILVER'), undefined);
  assert.equal(pick('OIL').coin, 'xyz:BRENTOIL');
  assert.match(pick('OIL').note, /Brent/);
});

test('price decimals and settings validation', () => {
  assert.deepEqual([autoDecimals(48026, 5), autoDecimals(3543.7, 4), autoDecimals(41.136, 2), autoDecimals(78.75, 3)], [0, 1, 3, 3]);
  assert.deepEqual(validate(DEFAULTS), {});
  assert.ok(validate({ ...DEFAULTS, theme: 'blue' }).theme);
  assert.ok(validate({ ...DEFAULTS, timezone: 'Mars/Base' }).timezone);
  assert.ok(validate({ ...DEFAULTS, emaPeriods: [50, 20, 200] }).emaPeriods);
  assert.ok(validate({ ...DEFAULTS, weights: { ...DEFAULTS.weights, '1d': 90 } }).weights);
});
