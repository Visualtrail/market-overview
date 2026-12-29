import { INSTRUMENTS, TIMEFRAMES } from '../config.js';
import { biasReasons, COMPONENTS, distanceTo } from '../analysis.js';
import { atrDecimals, dateTime, num, pctText, priceDecimals, tone } from '../format.js';
import { AtrCalculator, atrTableHtml, updateAtrTable } from './atr.js';
import { PriceChart } from './chart.js';
import { dayNote, setStats, STATS } from './dashboard.js';
import { Binder, BIAS_TONE, esc, onSegment, segmented, TREND_TONE } from './dom.js';
import { rangeHtml, updateRange } from './range.js';

const LEVEL_IDS = [['pdh', 'Previous day high (PDH)'], ['pdl', 'Previous day low (PDL)'], ['open', 'Daily open'], ['high', 'Current day high'], ['low', 'Current day low'], ['h4h', 'Current 4H high'], ['h4l', 'Current 4H low'], ['p4h', 'Previous completed 4H high'], ['p4l', 'Previous completed 4H low']];

export class Detail {
  constructor(root, app, key) {
    this.app = app;
    this.inst = app.data.get(key);
    this.tf = app.chartTf ?? app.settings.defaultTf;
    this.pane = app.chartPane ?? 'atr';
    const s = app.settings;
    const [p1, p2, p3] = s.emaPeriods;
    const IND = [
      [`EMA ${p1}`, 'e0'], [`EMA ${p2}`, 'e1'], [`EMA ${p3}`, 'e2'], [`RSI ${s.rsiPeriod}`, 'rsi'], [`ATR ${s.atrPeriod}`, 'atrv'],
      ['MACD', 'macd'], ['Signal', 'sig'], ['Histogram', 'hist'], [`Price vs EMA ${p1}`, 'v0'], [`Price vs EMA ${p2}`, 'v1'], ['Trend', 'trend'],
    ];
    root.innerHTML = `
      <nav class="tabs" aria-label="Instruments"><a class="back" href="#/"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M7 3 2 8l5 5M2 8h12" fill="none" stroke="currentColor" stroke-width="2"/></svg>Back to overview</a>${INSTRUMENTS.map((i) => `<a href="#/${i.key}" ${i.key === key ? 'aria-current="page"' : ''}>${i.key}</a>`).join('')}</nav>
      <section class="hero" data-k="hero">
        <div><h2>${key}</h2><p>${esc(this.inst.name)} <code data-k="market"></code></p><p class="warn" data-k="note"></p></div>
        <div><p class="price" data-k="x.price"></p><p class="change"><span data-k="x.r24"></span> <span data-k="x.r24p"></span> <small>24h</small><em data-k="flag"></em></p></div>
        <div class="hero-range"><small data-k="rangeText"></small>${rangeHtml('ruler')}</div>
        <div class="hero-bias"><strong data-k="bias"></strong><p><span data-k="bull"></span>, <span data-k="bear"></span></p></div>
      </section>
      <div class="split wide">
        <section class="panel chart-panel" aria-label="Candlestick chart">
          <div class="panel-head">${segmented('ctf', 'Chart timeframe', TIMEFRAMES.map((t) => ({ value: t.id, label: t.label })), this.tf)}
          ${segmented('pane', 'Lower indicator', [{ value: 'atr', label: 'ATR' }, { value: 'rsi', label: 'RSI' }, { value: 'macd', label: 'MACD' }], this.pane)}
          <button type="button" class="ghost full" data-full>Full screen</button></div>
          <div class="chart"><p class="loading">Loading candles from Hyperliquid</p></div>
        </section>
        <div class="stack">
          <section class="panel" aria-labelledby="h-atrt"><div class="panel-head"><h2 id="h-atrt">${key} ATR</h2></div>${atrTableHtml(s)}
            <p class="note">Five separate calculations, each from its own candles.</p></section>
          <section class="panel" id="calc" aria-label="ATR distance calculator"></section>
        </div>
      </div>
      <section class="panel bias-panel" aria-labelledby="h-bias"><div class="panel-head"><h2 id="h-bias">How the bias is calculated</h2></div>
        <div class="scroll"><table class="data"><thead><tr><th scope="col">Timeframe</th><th scope="col">Weight</th>${Object.entries(COMPONENTS).map(([id, c]) => `<th scope="col">${id === 'ema1' ? `Price vs EMA ${p1}` : id === 'ema2' ? `Price vs EMA ${p2}` : c.label}<small>${c.points} points</small></th>`).join('')}<th scope="col">Bullish score</th><th scope="col">Contribution</th></tr></thead>
        <tbody>${[...TIMEFRAMES].reverse().map((t) => `<tr><th scope="row">${t.label}</th><td data-k="w.${t.id}"></td>${Object.keys(COMPONENTS).map((c) => `<td data-k="v.${t.id}.${c}"></td>`).join('')}<td data-k="sc.${t.id}"></td><td class="strong" data-k="ct.${t.id}"></td></tr>`).join('')}</tbody>
        <tfoot><tr><th scope="row" colspan="9">Overall bullish score</th><td class="strong" data-k="total"></td></tr></tfoot></table></div>
        <ul class="reasons" data-k="reasons"></ul>
        <p class="note">Each component votes from fully bearish to fully bullish. A timeframe scores 0 to 100% bullish, and its contribution is that score times its weight. 60% or more on one side gives a bias, otherwise the result is neutral. It describes current conditions and is not a trading signal.</p></section>
      <section class="panel" aria-labelledby="h-ind"><div class="panel-head"><h2 id="h-ind">Technical indicators</h2></div>
        <div class="scroll"><table class="data"><thead><tr><th scope="col">Timeframe</th>${IND.map(([l]) => `<th scope="col">${l}</th>`).join('')}</tr></thead>
        <tbody>${TIMEFRAMES.map((t) => `<tr><th scope="row">${t.label}</th>${IND.map(([, id]) => `<td>${id === 'trend' ? `<span class="tag" data-k="i.${t.id}.trend"></span>` : `<span data-k="i.${t.id}.${id}"></span>`}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <p class="note">Values include the candle that is still forming, as on most charts. Trend is bullish when price is above EMA ${p1} and EMA ${p2} and EMA ${p1} is above EMA ${p2}, bearish when all three are reversed, otherwise neutral.</p></section>
      <div class="split even">
        <section class="panel" aria-labelledby="h-lev"><div class="panel-head"><h2 id="h-lev">Key levels</h2></div>
          <table class="data"><thead><tr><th scope="col">Level</th><th scope="col">Price</th><th scope="col">From current price</th></tr></thead>
          <tbody>${LEVEL_IDS.map(([id, l]) => `<tr><th scope="row">${l}</th><td class="strong" data-k="l.${id}"></td><td data-k="ld.${id}"></td></tr>`).join('')}</tbody></table></section>
        <section class="panel" aria-labelledby="h-st"><div class="panel-head"><h2 id="h-st">Daily statistics</h2></div>
          <dl class="rows two">${STATS.map(([l, id]) => `<div><dt>${l}</dt><dd data-k="x.${id}"></dd></div>`).join('')}<div><dt>ATR ${s.atrPeriod} (1D)</dt><dd data-k="x.atrD"></dd></div></dl>
          <p class="note" data-k="dayNote"></p></section>
      </div>`;
    this.b = new Binder(root);
    this.chartBox = root.querySelector('.chart');
    this.#fullScreen(root.querySelector('.chart-panel'), root.querySelector('[data-full]'));
    this.calc = new AtrCalculator(root.querySelector('#calc'), app, key);
    onSegment(root, 'ctf', (v) => { this.tf = app.chartTf = v; this.#resetChart(); this.update(Date.now()); });
    onSegment(root, 'pane', (v) => { this.pane = app.chartPane = v; this.chart?.show(this.tf, v); });
  }

  /**
   * The panel first covers the page, which works everywhere, iPhones included. Where the browser
   * allows it, real full screen is added on top. Leaving either one leaves both.
   */
  #fullScreen(panel, button) {
    const onKey = (e) => { if (e.key === 'Escape') set(false); };
    const set = (on) => {
      panel.classList.toggle('expanded', on);
      button.textContent = on ? 'Exit full screen' : 'Full screen';
      document[on ? 'addEventListener' : 'removeEventListener']('keydown', onKey);
      if (on) panel.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement === panel) document.exitFullscreen();
    };
    button.onclick = () => set(!panel.classList.contains('expanded'));
    panel.addEventListener('fullscreenchange', () => { if (document.fullscreenElement !== panel) set(false); });
  }

  /** Rebuild the chart in the new colours at the same position. The next update() creates it. */
  themeChanged() {
    this.keepRange = this.chart?.visibleRange;
    this.destroy();
  }

  #resetChart() {
    if (this.chart && this.inst.series[this.tf].last) this.chart.show(this.tf, this.pane);
    else { this.destroy(); this.chartBox.innerHTML = '<p class="loading">Loading candles from Hyperliquid</p>'; }
  }

  update(now) {
    const { app, b, inst } = this;
    const { settings, data } = app;
    const a = app.analysis(inst, now);
    const p = priceDecimals(inst, settings);
    const d = atrDecimals(inst, settings);
    const stale = inst.market && inst.lastMessage != null && data.isStale(inst, now);
    const missing = data.discovery.status === 'ready' && !inst.market;
    b.each('hero', (el) => el.classList.toggle('stale', !!stale));
    b.set('market', inst.market ? `${inst.market.coin} (${inst.market.dex ? `HIP-3 DEX: ${inst.market.dexName}` : 'default DEX'})` : missing ? 'No market' : 'Searching');
    b.set('note', inst.market?.note ?? inst.reason ?? '');
    b.set('flag', stale ? 'STALE' : '');
    setStats(b, 'x', a, inst, settings);
    if (missing) {
      b.set('x.price', 'Unavailable');
      const l = this.chartBox.querySelector('.loading');
      if (l) l.textContent = 'No candles: this instrument is unavailable.';
    }
    b.set('dayNote', dayNote(now, settings.timezone));
    updateAtrTable(b, a, inst, settings);
    this.calc.update();

    const day = a?.daily;
    b.set('rangeText', day?.low != null ? `Today's range, over the range of ${dateTime(day.prevDayStart, 'UTC', { day: 'numeric', month: 'short' })}` : 'Daily range');
    if (day) updateRange(b, 'ruler', day, (v) => num(v, p));
    const bias = a?.bias;
    b.set('bias', bias?.label ?? (missing ? 'Unavailable' : 'Loading'), BIAS_TONE[bias?.label] ?? '');
    b.set('bull', `${pctText(bias?.bull, 1)} bullish`);
    b.set('bear', `${pctText(bias?.bear, 1)} bearish${bias?.label && !bias.complete ? ' (partial data)' : ''}`);
    if (!a) return;

    for (const t of TIMEFRAMES) {
      const f = a.frames[t.id];
      const k = `i.${t.id}`;
      [0, 1, 2].forEach((n) => b.set(`${k}.e${n}`, num(f.ema?.[n], p)));
      b.set(`${k}.rsi`, num(f.rsi, 1));
      b.set(`${k}.atrv`, num(f.atr, d));
      b.set(`${k}.macd`, num(f.macd, d));
      b.set(`${k}.sig`, num(f.signal, d));
      b.set(`${k}.hist`, num(f.hist, d), tone(f.hist));
      [0, 1].forEach((n) => {
        const e = f.ema?.[n];
        const v = e == null ? null : (a.price / e - 1) * 100;
        b.set(`${k}.v${n}`, v == null ? 'n/a' : `${v >= 0 ? 'Above' : 'Below'} by ${pctText(Math.abs(v), 2)}`, tone(v));
      });
      b.set(`${k}.trend`, f.trend ?? 'n/a', TREND_TONE[f.trend] ?? '');
    }
    for (const l of a.levels) {
      b.set(`l.${l.id}`, num(l.value, p));
      b.set(`ld.${l.id}`, pctText(distanceTo(l.value, a.price), 2, true));
    }
    for (const r of bias.rows) {
      const id = r.tf.id;
      b.set(`w.${id}`, pctText(r.share * 100, 0));
      for (const c of Object.keys(COMPONENTS)) {
        const v = r.score?.votes[c]?.vote;
        b.set(`v.${id}.${c}`, v == null ? 'n/a' : v === 1 ? 'Bullish' : v > 0 ? 'Partly bullish' : v === -1 ? 'Bearish' : v < 0 ? 'Partly bearish' : 'Neutral', v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : 'flat');
      }
      b.set(`sc.${id}`, pctText(r.score?.bull, 1));
      b.set(`ct.${id}`, pctText(r.contribution, 1));
    }
    b.set('total', pctText(bias.bull, 1));
    const html = biasReasons(bias).map((r) => `<li data-tone="${r.tone}"><b>${r.tf}</b><span>${esc(r.text)}</span></li>`).join('');
    if (html !== this.reasonsHtml) { this.reasonsHtml = html; b.each('reasons', (el) => { el.innerHTML = html; }); }

    if (!this.chart && inst.series[this.tf].last) this.chart = new PriceChart(this.chartBox, inst, this.tf, this.pane, app, p);
    if (this.keepRange) { this.chart.visibleRange = this.keepRange; this.keepRange = null; }
    this.chart?.update(a.daily);
  }

  destroy() { this.chart?.destroy(); this.chart = null; }
}
