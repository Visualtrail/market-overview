// Textbook implementations, written separately from js/indicators.js and recalculated from scratch.
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
export function refEma(x, p) {
  const out = Array(x.length).fill(null);
  if (x.length < p) return out;
  out[p - 1] = avg(x.slice(0, p));
  const k = 2 / (p + 1);
  for (let i = p; i < x.length; i++) out[i] = x[i] * k + out[i - 1] * (1 - k);
  return out;
}
export function refAtr(b, p) {
  const tr = b.map((q, i) => (i ? Math.max(q.h - q.l, Math.abs(q.h - b[i - 1].c), Math.abs(q.l - b[i - 1].c)) : q.h - q.l));
  const out = Array(b.length).fill(null);
  if (b.length < p) return out;
  out[p - 1] = avg(tr.slice(0, p));
  for (let i = p; i < b.length; i++) out[i] = (out[i - 1] * (p - 1) + tr[i]) / p;
  return out;
}
export function refRsi(x, p) {
  const out = Array(x.length).fill(null);
  if (x.length <= p) return out;
  const d = x.slice(1).map((v, i) => v - x[i]);
  let g = avg(d.slice(0, p).map((v) => (v > 0 ? v : 0)));
  let l = avg(d.slice(0, p).map((v) => (v < 0 ? -v : 0)));
  const rsi = () => (l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
  out[p] = rsi();
  for (let i = p; i < d.length; i++) {
    g = (g * (p - 1) + Math.max(d[i], 0)) / p;
    l = (l * (p - 1) + Math.max(-d[i], 0)) / p;
    out[i + 1] = rsi();
  }
  return out;
}
export function refMacd(x, f, s, sig) {
  const a = refEma(x, f), b = refEma(x, s);
  const line = x.map((_, i) => (a[i] == null || b[i] == null ? null : a[i] - b[i]));
  const start = line.findIndex((v) => v != null);
  const signal = start < 0 ? line : [...Array(start).fill(null), ...refEma(line.slice(start), sig)];
  return { line, signal };
}
