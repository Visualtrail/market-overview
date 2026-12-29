const cache = new Map();
function nf(d, sign) {
  const k = `${d}${sign}`;
  if (!cache.has(k)) cache.set(k, new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: sign ? 'exceptZero' : 'negative' }));
  return cache.get(k);
}
export const NA = 'n/a';
export const num = (v, d = 2, sign = false) => (v == null || !Number.isFinite(v) ? NA : nf(d, sign).format(v));
export const pctText = (v, d = 2, sign = false) => (v == null || !Number.isFinite(v) ? NA : `${nf(d, sign).format(v)}%`);
export const tone = (v) => (v == null || v === 0 ? '' : v > 0 ? 'up' : 'down');

/** Hyperliquid prices have at most 5 significant digits and at most 6 - szDecimals decimals. */
export function autoDecimals(price, szDecimals) {
  if (!price) return 2;
  const intDigits = Math.max(1, Math.floor(Math.log10(price)) + 1);
  return Math.max(0, Math.min(6 - szDecimals, 5 - intDigits));
}
export const priceDecimals = (inst, settings) => settings.decimals[inst.key] ?? autoDecimals(inst.price, inst.market?.szDecimals ?? 0);
/** ATR, EMA and MACD are averages, so they get one digit more than the price and never fewer than two. */
export const atrDecimals = (inst, settings) => Math.max(2, priceDecimals(inst, settings) + 1);

const dtf = new Map();
export function dateTime(ms, timeZone, opts) {
  if (ms == null) return NA;
  const k = timeZone + JSON.stringify(opts);
  if (!dtf.has(k)) dtf.set(k, new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', ...opts }));
  return dtf.get(k).format(ms);
}
export const clock = (ms, tz) => dateTime(ms, tz, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const hhmm = (ms, tz) => dateTime(ms, tz, { hour: '2-digit', minute: '2-digit' });
