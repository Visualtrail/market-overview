import { INSTRUMENTS, TIMEFRAMES } from '../config.js';
import { atrDistance } from '../analysis.js';
import { atrDecimals, num, pctText, priceDecimals } from '../format.js';
import { Binder, segmented, onSegment, VOL_TONE } from './dom.js';

const tfOptions = TIMEFRAMES.map((t) => ({ value: t.id, label: t.label }));

/** One instrument, five independent ATR rows. */
export const atrTableHtml = (s) => `
  <table class="data">
    <thead><tr><th scope="col">Timeframe</th><th scope="col">ATR ${s.atrPeriod}</th><th scope="col">ATR %</th><th scope="col">Volatility</th></tr></thead>
    <tbody>${TIMEFRAMES.map((t) => `<tr><th scope="row">${t.label}</th><td class="strong" data-k="atr.${t.id}"></td><td data-k="atrp.${t.id}"></td><td><span class="tag" data-k="vol.${t.id}"></span></td></tr>`).join('')}</tbody>
  </table>`;

export function updateAtrTable(b, a, inst, settings) {
  const d = atrDecimals(inst, settings);
  for (const t of TIMEFRAMES) {
    const f = a?.frames[t.id];
    b.set(`atr.${t.id}`, num(f?.atr, d));
    b.set(`atrp.${t.id}`, pctText(f?.atrPct, 3));
    b.set(`vol.${t.id}`, f?.vol?.label ?? 'n/a', VOL_TONE[f?.vol?.label] ?? '');
  }
}

/** All instruments against all timeframes, in price units or percent. */
export const atrOverviewHtml = (s) => `
  <section class="panel" aria-labelledby="h-atr">
    <div class="panel-head">
      <h2 id="h-atr">ATR ${s.atrPeriod} by timeframe</h2>
      ${segmented('atrMode', 'ATR units', [{ value: 'abs', label: 'Value' }, { value: 'pct', label: 'Percent' }], s.atrMode)}
    </div>
    <div class="scroll"><table class="data atr-grid">
      <thead><tr><th scope="col">Instrument</th>${TIMEFRAMES.map((t) => `<th scope="col">ATR ${t.label}</th>`).join('')}</tr></thead>
      <tbody>${INSTRUMENTS.map((i) => `<tr><th scope="row"><a href="#/${i.key}">${i.key}</a></th>
        ${TIMEFRAMES.map((t) => `<td><span class="strong" data-k="ov.${i.key}.${t.id}"></span><small data-k="ovv.${i.key}.${t.id}"></small></td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <p class="note">Each value uses only the candles of its own timeframe. LOW, NORMAL and HIGH compare the ATR with its own median over the last 100 closed candles: below 0.8 times is LOW, above 1.25 times is HIGH.</p>
  </section>`;

export function updateAtrOverview(b, inst, a, settings) {
  for (const t of TIMEFRAMES) {
    const f = a?.frames[t.id];
    b.set(`ov.${inst.key}.${t.id}`, settings.atrMode === 'pct' ? pctText(f?.atrPct, 3) : num(f?.atr, atrDecimals(inst, settings)));
    b.set(`ovv.${inst.key}.${t.id}`, f?.vol?.label ?? '', VOL_TONE[f?.vol?.label] ?? '');
  }
}

export class AtrCalculator {
  constructor(root, app, key) {
    const { settings } = app;
    this.app = app;
    this.sel = { key: key ?? 'BTC', tf: settings.defaultTf, mult: settings.atrMultipliers[Math.min(1, settings.atrMultipliers.length - 1)] };
    root.innerHTML = `
      <div class="panel-head"><h2>ATR distance calculator</h2></div>
      <div class="controls">
        ${key ? '' : segmented('key', 'Instrument', INSTRUMENTS.map((i) => ({ value: i.key, label: i.key })), this.sel.key)}
        ${segmented('tf', 'Timeframe', tfOptions, this.sel.tf)}
        ${segmented('mult', 'ATR multiplier', settings.atrMultipliers.map((m) => ({ value: m, label: `${Number.isInteger(m * 10) ? m.toFixed(1) : m}x` })), this.sel.mult)}
      </div>
      <dl class="calc">
        <div class="lvl"><dt>Upper level</dt><dd data-k="upper" data-tone="up"></dd></div>
        <div class="lvl mid"><dt>Current price</dt><dd data-k="price"></dd></div>
        <div class="lvl"><dt>Lower level</dt><dd data-k="lower" data-tone="down"></dd></div>
        <div><dt data-k="atrLabel"></dt><dd data-k="atr"></dd></div>
        <div><dt>Multiplier</dt><dd data-k="mult"></dd></div>
        <div><dt>Distance</dt><dd data-k="dist"></dd></div>
        <div><dt>Distance %</dt><dd data-k="pct"></dd></div>
      </dl>
      <p class="note">Distance = ATR × multiplier, measured from the current price. For analysis only; no orders are placed.</p>`;
    this.b = new Binder(root);
    if (!key) onSegment(root, 'key', (v) => { this.sel.key = v; this.update(); });
    onSegment(root, 'tf', (v) => { this.sel.tf = v; this.update(); });
    onSegment(root, 'mult', (v) => { this.sel.mult = Number(v); this.update(); });
  }

  update() {
    const { key, tf, mult } = this.sel;
    const { data, settings } = this.app;
    const inst = data.get(key);
    const atr = inst.market ? inst.series[tf].latest?.atr : null;
    const r = atrDistance(atr, mult, inst.price);
    const p = priceDecimals(inst, settings);
    const d = atrDecimals(inst, settings);
    this.b.set('atrLabel', `ATR ${settings.atrPeriod} (${TIMEFRAMES.find((t) => t.id === tf).label})`);
    this.b.set('atr', num(atr, d));
    this.b.set('mult', `${mult}x`);
    this.b.set('dist', num(r?.distance, d));
    this.b.set('pct', pctText(r?.pct, 3));
    this.b.set('price', num(inst.price, p));
    this.b.set('upper', num(r?.upper, p));
    this.b.set('lower', num(r?.lower, p));
  }
}
