import { INSTRUMENTS, TIMEFRAMES } from '../config.js';
import { atrDecimals, dateTime, hhmm, num, pctText, priceDecimals, tone } from '../format.js';
import { AtrCalculator, atrOverviewHtml, updateAtrOverview } from './atr.js';
import { Binder, BIAS_TONE, onSegment, TREND_TONE } from './dom.js';
import { rangeHtml, updateRange } from './range.js';

const row = (k, label, id) => `<div><dt>${label}</dt><dd data-k="${k}.${id}"></dd></div>`;

const card = (i, s) => `
  <article class="card" data-k="${i.key}.card" aria-labelledby="c-${i.key}">
    <header><h2 id="c-${i.key}">${i.key}</h2><span>${i.name}</span><code data-k="${i.key}.market"></code></header>
    <p class="price" data-k="${i.key}.price"></p>
    <p class="change"><span data-k="${i.key}.chg"></span> <span data-k="${i.key}.chgp"></span> <small>24h</small><em data-k="${i.key}.flag"></em></p>
    ${rangeHtml(`${i.key}.ruler`)}
    <dl class="rows">
      ${row(i.key, 'Daily open', 'open')}${row(i.key, 'Daily high', 'high')}${row(i.key, 'Daily low', 'low')}
      ${row(i.key, 'Prev. day high', 'pdh')}${row(i.key, 'Prev. day low', 'pdl')}
      ${row(i.key, 'To daily high', 'toHigh')}${row(i.key, 'To daily low', 'toLow')}
      ${row(i.key, 'Daily range', 'range')}${row(i.key, 'Daily range %', 'rangePct')}
      ${row(i.key, `RSI ${s.rsiPeriod} (1D)`, 'rsi')}${row(i.key, `ATR ${s.atrPeriod} (1D)`, 'atr')}
    </dl>
    <div class="bias"><strong data-k="${i.key}.bias"></strong><span data-k="${i.key}.biasPct"></span></div>
    <a class="button" href="#/${i.key}">Open ${i.key} analysis</a>
  </article>`;

export const STATS = [
  ['Current price', 'price', 'p'], ['Day open', 'open', 'p'], ['Day high', 'high', 'p'], ['Day low', 'low', 'p'],
  ['Previous day high', 'pdh', 'p'], ['Previous day low', 'pdl', 'p'], ['Previous day close', 'pdc', 'p'],
  ['Daily change', 'change', 'ps'], ['Daily change %', 'changePct', '%s'],
  ['Daily range', 'range', 'p'], ['Daily range %', 'rangePct', '%'], ['Position in range', 'position', '%0'],
  ['Distance to PDH', 'toPdh', '%s'], ['Distance to PDL', 'toPdl', '%s'], ['Distance from open', 'fromOpen', '%s'],
];

export function setStats(b, k, a, inst, settings) {
  const p = priceDecimals(inst, settings);
  for (const [, id, f] of STATS) {
    const v = a?.daily[id];
    const colored = id === 'change' || id === 'changePct' || id === 'fromOpen';
    b.set(`${k}.${id}`, f[0] === 'p' ? num(v, p, f === 'ps') : pctText(v, f === '%0' ? 0 : 2, f === '%s'), colored ? tone(v) : '');
  }
  b.set(`${k}.atrD`, num(a?.frames['1d'].atr, atrDecimals(inst, settings)));
  const r = a?.rolling;
  b.set(`${k}.r24`, num(r?.change, p, true), tone(r?.change));
  b.set(`${k}.r24p`, pctText(r?.changePct, 2, true), tone(r?.changePct));
  b.set(`${k}.r24prev`, num(r?.prev, p));
}

/** Explains the day boundary in the user's own timezone. */
export const dayNote = (now, tz) => {
  const start = Math.floor(now / 86_400_000) * 86_400_000;
  return `Daily values come from Hyperliquid daily candles, which run from 00:00 to 24:00 UTC. The current one opened ${dateTime(start, tz, { weekday: 'short' })} at ${hhmm(start, tz)} ${tz} time. Daily change is measured from the previous day's close. The rolling 24h values are Hyperliquid's own: mark price against the price 24 hours ago.`;
};

export class Dashboard {
  constructor(root, app) {
    this.app = app;
    const s = app.settings;
    root.innerHTML = `
      <nav class="strip" aria-label="Instruments">${INSTRUMENTS.map((i) => `<a href="#/${i.key}"><b>${i.key}</b><span data-k="${i.key}.price"></span><span data-k="${i.key}.chgp"></span><em data-k="${i.key}.bias"></em></a>`).join('')}</nav>
      <section class="cards" aria-label="Instruments">${INSTRUMENTS.map((i) => card(i, s)).join('')}</section>
      <div class="split">${atrOverviewHtml(s)}<section class="panel" id="calc" aria-label="ATR distance calculator"></section></div>
      <section class="panel" aria-labelledby="h-mtf">
        <div class="panel-head"><h2 id="h-mtf">Trend and bias by timeframe</h2></div>
        <div class="scroll"><table class="data trend-grid">
          <thead><tr><th scope="col">Instrument</th>${TIMEFRAMES.map((t) => `<th scope="col">${t.label}</th>`).join('')}<th scope="col">Bullish</th><th scope="col">Bearish</th><th scope="col">Bias</th></tr></thead>
          <tbody>${INSTRUMENTS.map((i) => `<tr><th scope="row"><a href="#/${i.key}">${i.key}</a></th>
            ${TIMEFRAMES.map((t) => `<td><span class="tag" data-k="${i.key}.tr.${t.id}"></span><small data-k="${i.key}.rs.${t.id}"></small></td>`).join('')}
            <td data-k="${i.key}.bull"></td><td data-k="${i.key}.bear"></td><td><span class="tag" data-k="${i.key}.bias"></span></td></tr>`).join('')}</tbody>
        </table></div>
        <p class="note">Bias weighs 1D ${s.weights['1d']}%, 4H ${s.weights['4h']}%, 1H ${s.weights['1h']}%, 15M ${s.weights['15m']}% and 5M ${s.weights['5m']}%. A side needs 60% to become a bias. It describes current conditions and is not a trading signal.</p>
      </section>
      <section class="panel" aria-labelledby="h-day">
        <div class="panel-head"><h2 id="h-day">Daily statistics</h2></div>
        <div class="scroll"><table class="data">
          <thead><tr><th scope="col">Calendar day (UTC)</th>${INSTRUMENTS.map((i) => `<th scope="col">${i.key}</th>`).join('')}</tr></thead>
          <tbody>${[...STATS.map(([l, id]) => [l, id]), [`ATR ${s.atrPeriod} (1D)`, 'atrD']].map(([l, id]) => `<tr><th scope="row">${l}</th>${INSTRUMENTS.map((i) => `<td data-k="${i.key}.${id}"></td>`).join('')}</tr>`).join('')}</tbody>
          <thead><tr><th scope="col" colspan="6">Rolling 24 hours (from Hyperliquid)</th></tr></thead>
          <tbody>${[['Price 24h ago', 'r24prev'], ['24h change', 'r24'], ['24h change %', 'r24p']].map(([l, id]) => `<tr><th scope="row">${l}</th>${INSTRUMENTS.map((i) => `<td data-k="${i.key}.${id}"></td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>
        <p class="note" data-k="dayNote"></p>
      </section>`;
    this.b = new Binder(root);
    this.calc = new AtrCalculator(root.querySelector('#calc'), app);
    onSegment(root, 'atrMode', (v) => { app.patchSettings({ atrMode: v }); this.update(Date.now()); });
  }

  update(now) {
    const { app, b } = this;
    const { settings, data } = app;
    b.set('dayNote', dayNote(now, settings.timezone));
    for (const inst of data.instruments) {
      const k = inst.key;
      const a = app.analysis(inst, now);
      const p = priceDecimals(inst, settings);
      const f = (v) => num(v, p);
      const stale = inst.market && inst.lastMessage != null && data.isStale(inst, now);
      const missing = data.discovery.status === 'ready' && !inst.market;
      b.each(`${k}.card`, (el) => { el.classList.toggle('stale', !!stale); el.classList.toggle('missing', missing); });
      b.set(`${k}.market`, inst.market?.coin ?? (missing ? 'No market' : 'Searching'));
      b.set(`${k}.flag`, stale ? 'STALE' : inst.market?.note ?? inst.reason ?? '');
      setStats(b, k, a, inst, settings);
      if (missing) b.set(`${k}.price`, 'Unavailable');
      const r = a?.rolling;
      b.set(`${k}.chg`, num(r?.change, p, true), tone(r?.change));
      b.set(`${k}.chgp`, pctText(r?.changePct, 2, true), tone(r?.changePct));
      b.set(`${k}.toHigh`, pctText(a?.daily.toHigh, 2, true));
      b.set(`${k}.toLow`, pctText(a?.daily.toLow, 2, true));
      b.set(`${k}.rsi`, num(a?.frames['1d'].rsi, 1));
      b.set(`${k}.atr`, num(a?.frames['1d'].atr, atrDecimals(inst, settings)));
      if (a) updateRange(b, `${k}.ruler`, a.daily, f);
      for (const t of TIMEFRAMES) {
        const fr = a?.frames[t.id];
        b.set(`${k}.tr.${t.id}`, fr?.trend ?? 'n/a', TREND_TONE[fr?.trend] ?? '');
        b.set(`${k}.rs.${t.id}`, fr?.rsi == null ? '' : `RSI ${num(fr.rsi, 0)}`);
      }
      const bias = a?.bias;
      const tn = BIAS_TONE[bias?.label] ?? '';
      b.set(`${k}.bias`, bias?.label ?? (missing ? 'Unavailable' : 'Loading'), tn);
      b.set(`${k}.biasPct`, bias?.label ? `${num(bias.bull, 0)}% bullish${bias.complete ? '' : ', partial data'}` : '');
      b.set(`${k}.bull`, pctText(bias?.bull, 0));
      b.set(`${k}.bear`, pctText(bias?.bear, 0));
      updateAtrOverview(b, inst, a, settings);
    }
    this.calc.update();
  }
  destroy() {}
}
