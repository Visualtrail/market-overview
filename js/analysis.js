import { DAY_MS, TIMEFRAMES, TF_BY_ID } from './config.js';

const pct = (a, b) => (a == null || b == null || !b ? null : (a / b) * 100);
const sub = (a, b) => (a == null || b == null ? null : a - b);
/** Move, in percent, needed to get from the current price to a level. */
export const distanceTo = (level, price) => pct(sub(level, price), price);

/** Current ATR % compared with the median ATR % of the last 100 closed bars on the same timeframe. */
export const VOL_LOW = 0.8;
export const VOL_HIGH = 1.25;
export function volatility(atrPct, baseline) {
  if (atrPct == null || !baseline) return null;
  const ratio = atrPct / baseline;
  return { ratio, label: ratio < VOL_LOW ? 'LOW' : ratio > VOL_HIGH ? 'HIGH' : 'NORMAL' };
}

export function classifyTrend(price, ema1, ema2) {
  if (price == null || ema1 == null || ema2 == null) return null;
  if (price > ema1 && price > ema2 && ema1 > ema2) return 'BULLISH';
  if (price < ema1 && price < ema2 && ema1 < ema2) return 'BEARISH';
  return 'NEUTRAL';
}

/** The forming bar and the completed one before it. If no trade opened the current period yet, current is null. */
function currentAndPrevious(series, now) {
  const start = Math.floor(now / series.tf.ms) * series.tf.ms;
  const last = series.last;
  if (!last) return { cur: null, prev: null };
  return last.t >= start ? { cur: last, prev: series.bars.at(-2) ?? null } : { cur: null, prev: last };
}

/** Calendar-day statistics from Hyperliquid daily candles, which open at 00:00 UTC. */
export function dailyStats(series, price, now) {
  const { cur, prev } = currentAndPrevious(series, now);
  const s = {
    dayStart: Math.floor(now / DAY_MS) * DAY_MS,
    open: cur?.o ?? null, high: cur?.h ?? null, low: cur?.l ?? null,
    prevDayStart: prev?.t ?? null,
    pdh: prev?.h ?? null, pdl: prev?.l ?? null, pdc: prev?.c ?? null,
    price,
  };
  s.change = sub(price, s.pdc);
  s.changePct = pct(s.change, s.pdc);
  s.range = sub(s.high, s.low);
  s.rangePct = pct(s.range, s.low);
  s.position = s.range && price != null ? Math.min(100, Math.max(0, ((price - s.low) / s.range) * 100)) : null;
  s.toHigh = distanceTo(s.high, price);
  s.toLow = distanceTo(s.low, price);
  s.toPdh = distanceTo(s.pdh, price);
  s.toPdl = distanceTo(s.pdl, price);
  s.fromOpen = pct(sub(price, s.open), s.open);
  return s;
}

export function keyLevels(daily, series4h, now) {
  const { cur, prev } = currentAndPrevious(series4h, now);
  return [
    { id: 'pdh', label: 'Previous day high (PDH)', value: daily.pdh },
    { id: 'pdl', label: 'Previous day low (PDL)', value: daily.pdl },
    { id: 'open', label: 'Daily open', value: daily.open },
    { id: 'high', label: 'Current day high', value: daily.high },
    { id: 'low', label: 'Current day low', value: daily.low },
    { id: 'h4h', label: 'Current 4H high', value: cur?.h ?? null },
    { id: 'h4l', label: 'Current 4H low', value: cur?.l ?? null },
    { id: 'p4h', label: 'Previous 4H high', value: prev?.h ?? null },
    { id: 'p4l', label: 'Previous 4H low', value: prev?.l ?? null },
  ];
}

/** Points per component of one timeframe score. They add up to 100. */
export const COMPONENTS = {
  alignment: { points: 25, label: 'EMA alignment' },
  ema1: { points: 10, label: 'Price vs EMA' },
  ema2: { points: 15, label: 'Price vs EMA' },
  rsi: { points: 15, label: 'RSI' },
  macd: { points: 15, label: 'MACD' },
  trend: { points: 20, label: 'Trend' },
};

/** Score one timeframe. Every component votes from -1 (bearish) to +1 (bullish). */
export function scoreTimeframe(ind, price, settings) {
  if (!ind || price == null) return null;
  const [e1, e2, e3] = ind.ema;
  const [p1, p2, p3] = settings.emaPeriods;
  const votes = {};

  if (e1 != null && e2 != null) {
    const dir = Math.sign(e1 - e2);
    const full = e3 != null && Math.sign(e2 - e3) === dir;
    votes.alignment = {
      vote: full ? dir : dir / 2,
      text: full
        ? `EMA ${p1}, ${p2} and ${p3} stacked ${dir > 0 ? 'bullish' : 'bearish'}`
        : `EMA ${p1} ${dir > 0 ? 'above' : 'below'} EMA ${p2}${e3 == null ? `, EMA ${p3} not available` : `, EMA ${p3} disagrees`}`,
    };
  }
  const side = (e) => (price > e ? 'above' : price < e ? 'below' : 'at');
  if (e1 != null) votes.ema1 = { vote: Math.sign(price - e1), text: `Price ${side(e1)} EMA ${p1}` };
  if (e2 != null) votes.ema2 = { vote: Math.sign(price - e2), text: `Price ${side(e2)} EMA ${p2}` };
  if (ind.rsi != null) {
    const r = ind.rsi;
    votes.rsi = {
      vote: r >= 55 ? 1 : r <= 45 ? -1 : 0,
      text: `RSI ${r.toFixed(1)} is ${r >= 55 ? 'bullish (55 or more)' : r <= 45 ? 'bearish (45 or less)' : 'neutral (45 to 55)'}`,
    };
  }
  if (ind.signal != null) {
    const dir = Math.sign(ind.macd - ind.signal);
    const confirmed = Math.sign(ind.macd) === dir;
    votes.macd = {
      vote: confirmed ? dir : dir / 2,
      text: `MACD ${dir > 0 ? 'above' : dir < 0 ? 'below' : 'at'} signal, ${ind.macd >= 0 ? 'above' : 'below'} zero`,
    };
  }
  const trend = classifyTrend(price, e1, e2);
  if (trend) votes.trend = { vote: trend === 'BULLISH' ? 1 : trend === 'BEARISH' ? -1 : 0, text: `Trend is ${trend.toLowerCase()}` };

  let sum = 0;
  let max = 0;
  for (const [id, v] of Object.entries(votes)) {
    sum += v.vote * COMPONENTS[id].points;
    max += COMPONENTS[id].points;
  }
  if (!max) return null;
  const bull = 50 + (sum / max) * 50;
  return { bull, bear: 100 - bull, votes, trend };
}

export const BIAS_THRESHOLD = 60;

/** Weighted bias. Timeframes without data are left out and the remaining weights rescaled. */
export function marketBias(seriesByTf, price, settings) {
  const rows = TIMEFRAMES.map((tf) => ({
    tf,
    weight: settings.weights[tf.id],
    score: scoreTimeframe(seriesByTf[tf.id].latest, price, settings),
  }));
  const used = rows.filter((r) => r.score && r.weight > 0);
  const total = used.reduce((a, r) => a + r.weight, 0);
  for (const r of rows) {
    r.share = r.score && total ? r.weight / total : 0;
    r.contribution = r.score ? r.share * r.score.bull : null;
  }
  if (!total) return { label: null, bull: null, bear: null, rows, complete: false };
  const bull = used.reduce((a, r) => a + r.contribution, 0);
  const bear = 100 - bull;
  const label = bull >= BIAS_THRESHOLD ? 'LONG BIAS' : bear >= BIAS_THRESHOLD ? 'SHORT BIAS' : 'NEUTRAL / WAIT';
  return { label, bull, bear, rows, complete: rows.every((r) => r.score || !r.weight) };
}

/** Plain sentences, heaviest timeframe first. */
export function biasReasons(bias) {
  return [...bias.rows].filter((r) => r.score).sort((a, b) => b.share - a.share).map((r) => ({
    tf: r.tf.label,
    tone: r.score.bull >= BIAS_THRESHOLD ? 'up' : r.score.bear >= BIAS_THRESHOLD ? 'down' : 'flat',
    text: `${Object.values(r.score.votes).map((v) => v.text).join('. ')}.`,
  }));
}

export function atrDistance(atr, multiplier, price) {
  if (atr == null || price == null || !multiplier) return null;
  const distance = atr * multiplier;
  return { distance, pct: (distance / price) * 100, upper: price + distance, lower: price - distance };
}

/** Everything the UI shows for one instrument, calculated from its current state. */
export function analyze(inst, settings, now = Date.now()) {
  const price = inst.price;
  const daily = dailyStats(inst.series['1d'], price, now);
  const prev = inst.ctx?.prevDayPx ?? null;
  const mark = inst.ctx?.markPx ?? null;
  const frames = Object.fromEntries(TIMEFRAMES.map((tf) => {
    const s = inst.series[tf.id];
    const i = s.latest;
    const atrPct = i?.atr == null || !price ? null : (i.atr / price) * 100;
    return [tf.id, {
      status: s.status, bars: s.bars.length, ...i, atrPct,
      vol: volatility(atrPct, s.atrBaseline),
      trend: i ? classifyTrend(price, i.ema[0], i.ema[1]) : null,
    }];
  }));
  return {
    price, daily, frames,
    rolling: { prev, mark, change: sub(mark, prev), changePct: pct(sub(mark, prev), prev) },
    levels: keyLevels(daily, inst.series['4h'], now),
    bias: marketBias(inst.series, price, settings),
  };
}
export { TF_BY_ID };
