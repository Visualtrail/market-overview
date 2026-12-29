// Checks the app's own modules against live Hyperliquid data: npm run check:live
import { analyze } from '../js/analysis.js';
import { HISTORY_BARS, INSTRUMENTS, TIMEFRAMES } from '../js/config.js';
import { discoverMarkets } from '../js/discovery.js';
import { fetchCandles, HyperliquidSocket } from '../js/hyperliquid.js';
import { CandleSeries, toBar } from '../js/series.js';
import { DEFAULTS } from '../js/settings.js';
import { refAtr, refEma, refMacd, refRsi } from './reference.mjs';

let failed = 0;
const check = (ok, text) => { if (!ok) { failed += 1; console.log(`FAIL  ${text}`); } };
const same = (a, b) => (a == null && b == null) || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

const found = await discoverMarkets();
const live = [];
for (const def of INSTRUMENTS) {
  const { market, reason } = found[def.key];
  console.log(`${def.key.padEnd(7)}${market ? `${market.coin}  (${market.dexName})${market.note ? `  ${market.note}` : ''}` : `UNAVAILABLE  ${reason}`}`);
  if (market) live.push({ ...def, market });
}

// Listen while the candles load.
const seen = {};
const socket = new HyperliquidSocket({
  onStatus: () => {},
  onMessage: ({ channel, data }) => { const k = `${data.coin ?? data.s} ${channel}`; seen[k] = (seen[k] ?? 0) + 1; },
});
socket.subscribe(live.flatMap((i) => [{ type: 'activeAssetCtx', coin: i.market.coin }, { type: 'candle', coin: i.market.coin, interval: '5m' }]));
const listening = new Promise((r) => setTimeout(r, 30_000));

console.log(`\nATR 14      ${TIMEFRAMES.map((t) => t.label.padStart(12)).join('')}`);
await Promise.all(live.map(async (inst) => {
  inst.series = {};
  for (const tf of TIMEFRAMES) {
    const now = Date.now();
    const bars = (await fetchCandles(inst.market.coin, tf.id, now - HISTORY_BARS * tf.ms, now)).map(toBar);
    const s = inst.series[tf.id] = new CandleSeries(tf, DEFAULTS);
    s.merge(bars);
    const where = `${inst.key} ${tf.label}`;
    const x = bars.map((b) => b.c);
    const m = refMacd(x, 12, 26, 9);
    check(bars.every((b, i) => !i || b.t - bars[i - 1].t === tf.ms), `${where}: candles have gaps`);
    check(now - s.last.t < tf.ms * 2, `${where}: newest candle is old`);
    check(same(s.latest.atr, refAtr(bars, 14).at(-1)), `${where}: ATR`);
    check(same(s.latest.rsi, refRsi(x, 14).at(-1)), `${where}: RSI`);
    check(same(s.latest.macd, m.line.at(-1)) && same(s.latest.signal, m.signal.at(-1)), `${where}: MACD`);
    [20, 50, 200].forEach((p, k) => check(same(s.latest.ema[k], refEma(x, p).at(-1)), `${where}: EMA ${p}`));
  }
  inst.price = inst.series['5m'].last.c;
  const a = analyze(inst, DEFAULTS);
  const h = inst.series['1h'].bars; // rebuild daily levels from hourly candles
  const day = (n) => h.filter((b) => Math.floor(b.t / 864e5) === Math.floor(Date.now() / 864e5) - n);
  const hi = (l) => Math.max(...l.map((b) => b.h));
  const lo = (l) => Math.min(...l.map((b) => b.l));
  check(a.daily.pdh === hi(day(1)) && a.daily.pdl === lo(day(1)), `${inst.key}: PDH/PDL differ from hourly candles`);
  check(a.daily.pdc === day(1).at(-1).c, `${inst.key}: previous close differs from hourly candles`);
  check(a.daily.open == null || a.daily.open === day(0)[0].o, `${inst.key}: day open differs from hourly candles`);
}));
for (const inst of live) {
  console.log(inst.key.padEnd(12) + TIMEFRAMES.map((t) => inst.series[t.id].latest.atr.toFixed(4).padStart(12)).join(''));
}

await listening;
console.log('\nWebSocket messages in 30 seconds');
for (const i of live) {
  console.log(`${i.key.padEnd(7)}price context ${seen[`${i.market.coin} activeAssetCtx`] ?? 0}, trades in candles ${seen[`${i.market.coin} candle`] ?? 0}`);
  check(seen[`${i.market.coin} activeAssetCtx`], `${i.key}: no live messages`);
}
console.log(failed ? `\n${failed} checks failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
