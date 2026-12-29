import { INSTRUMENTS, TF_BY_ID, TIMEFRAMES } from './config.js';

const KEY = 'market-overview.settings.v1';

export const DEFAULTS = {
  timezone: 'Europe/Vilnius',
  atrPeriod: 14,
  atrMultipliers: [1, 1.5, 2, 2.5, 3],
  emaPeriods: [20, 50, 200],
  rsiPeriod: 14,
  macdFast: 12,
  macdSlow: 26,
  macdSignal: 9,
  weights: { '1d': 35, '4h': 30, '1h': 20, '15m': 10, '5m': 5 },
  defaultTf: '1h',
  decimals: Object.fromEntries(INSTRUMENTS.map((i) => [i.key, null])), // null = automatic
  atrMode: 'abs',
  theme: 'dark',
};

const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/** Returns a map of field -> message. Empty means valid. */
export function validate(s) {
  const e = {};
  try { new Intl.DateTimeFormat('en-GB', { timeZone: s.timezone || 'invalid' }); } catch { e.timezone = 'Unknown timezone. Use a name such as Europe/Vilnius.'; }
  for (const k of ['atrPeriod', 'rsiPeriod', 'macdSignal']) if (!isInt(s[k], 2, 100)) e[k] = 'Enter a whole number from 2 to 100.';
  if (!isInt(s.macdFast, 2, 100) || !isInt(s.macdSlow, 3, 200) || s.macdFast >= s.macdSlow) e.macdFast = 'The fast period must be shorter than the slow period (up to 200).';
  const p = s.emaPeriods;
  if (!Array.isArray(p) || p.length !== 3 || !p.every((n) => isInt(n, 2, 300)) || !(p[0] < p[1] && p[1] < p[2])) e.emaPeriods = 'Enter three whole numbers from 2 to 300, shortest first.';
  const m = s.atrMultipliers;
  if (!Array.isArray(m) || !m.length || m.length > 8 || !m.every((n) => Number.isFinite(n) && n > 0 && n <= 20)) e.atrMultipliers = 'Enter 1 to 8 numbers above 0, up to 20, separated by commas.';
  const w = TIMEFRAMES.map((t) => s.weights?.[t.id]);
  if (!w.every((n) => Number.isFinite(n) && n >= 0 && n <= 100) || Math.abs(w.reduce((a, b) => a + b, 0) - 100) > 0.01) e.weights = 'The five weights must add up to 100.';
  if (!TF_BY_ID[s.defaultTf]) e.defaultTf = 'Choose a timeframe.';
  if (!INSTRUMENTS.every((i) => s.decimals?.[i.key] === null || isInt(s.decimals?.[i.key], 0, 6))) e.decimals = 'Decimals must be automatic or 0 to 6.';
  if (!['dark', 'light'].includes(s.theme)) e.theme = 'Choose a theme.';
  return e;
}

export function loadSettings() {
  const base = structuredClone(DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const merged = { ...base, ...saved, weights: { ...base.weights, ...saved.weights }, decimals: { ...base.decimals, ...saved.decimals } };
    return Object.keys(validate(merged)).length ? base : merged;
  } catch { return base; }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
