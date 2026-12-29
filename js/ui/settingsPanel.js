import { INSTRUMENTS, TIMEFRAMES } from '../config.js';
import { DEFAULTS, validate } from '../settings.js';
import { esc } from './dom.js';

const field = (name, label, value, attrs = 'type="number" step="1"') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const err = (name) => `<p class="error" data-err="${name}" role="alert"></p>`;

export function openSettings(dialog, settings, onSave) {
  const render = (s) => {
    dialog.innerHTML = `<form novalidate>
      <h2 id="settings-title">Settings</h2>
      <fieldset><legend>Display</legend><div class="grid">
        ${field('timezone', 'Timezone', s.timezone, 'list="zones" autocomplete="off"')}
        <label>Default chart timeframe<select name="defaultTf">${TIMEFRAMES.map((t) => `<option value="${t.id}" ${t.id === s.defaultTf ? 'selected' : ''}>${t.label}</option>`).join('')}</select></label>
        </div><datalist id="zones">${Intl.supportedValuesOf('timeZone').map((z) => `<option>${z}</option>`).join('')}</datalist>${err('timezone')}</fieldset>
      <fieldset><legend>Indicators</legend><div class="grid">
        ${field('atrPeriod', 'ATR period', s.atrPeriod)}${field('rsiPeriod', 'RSI period', s.rsiPeriod)}
        ${field('emaPeriods', 'EMA periods', s.emaPeriods.join(', '), 'inputmode="text"')}${field('atrMultipliers', 'ATR multipliers', s.atrMultipliers.join(', '), 'inputmode="text"')}
        ${field('macdFast', 'MACD fast', s.macdFast)}${field('macdSlow', 'MACD slow', s.macdSlow)}${field('macdSignal', 'MACD signal', s.macdSignal)}
        </div>${['atrPeriod', 'rsiPeriod', 'emaPeriods', 'atrMultipliers', 'macdFast', 'macdSignal'].map(err).join('')}</fieldset>
      <fieldset><legend>Market bias weights, in percent</legend><div class="grid five">
        ${[...TIMEFRAMES].reverse().map((t) => field(`w_${t.id}`, t.label, s.weights[t.id])).join('')}</div>${err('weights')}</fieldset>
      <fieldset><legend>Price decimals</legend><div class="grid five">
        ${INSTRUMENTS.map((i) => `<label>${i.key}<select name="d_${i.key}"><option value="">Auto</option>${[0, 1, 2, 3, 4, 5, 6].map((n) => `<option ${s.decimals[i.key] === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`).join('')}</div>${err('decimals')}</fieldset>
      <div class="actions"><button type="button" class="ghost" data-reset>Restore defaults</button><span></span><button type="button" class="ghost" data-cancel>Cancel</button><button type="submit" class="button">Save settings</button></div>
    </form>`;
    const form = dialog.querySelector('form');
    dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
    dialog.querySelector('[data-reset]').onclick = () => render({ ...structuredClone(DEFAULTS), atrMode: settings.atrMode, theme: settings.theme });
    form.onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const n = (k) => (String(f.get(k)).trim() === '' ? NaN : Number(f.get(k)));
      const list = (k) => String(f.get(k)).split(/[,;\s]+/).filter(Boolean).map(Number);
      const next = {
        ...settings,
        timezone: String(f.get('timezone')).trim(), defaultTf: f.get('defaultTf'),
        atrPeriod: n('atrPeriod'), rsiPeriod: n('rsiPeriod'), macdFast: n('macdFast'), macdSlow: n('macdSlow'), macdSignal: n('macdSignal'),
        emaPeriods: list('emaPeriods'), atrMultipliers: list('atrMultipliers'),
        weights: Object.fromEntries(TIMEFRAMES.map((t) => [t.id, n(`w_${t.id}`)])),
        decimals: Object.fromEntries(INSTRUMENTS.map((i) => [i.key, f.get(`d_${i.key}`) === '' ? null : n(`d_${i.key}`)])),
      };
      const errors = validate(next);
      for (const el of form.querySelectorAll('[data-err]')) el.textContent = errors[el.dataset.err] ?? '';
      if (Object.keys(errors).length) return;
      dialog.close();
      onSave(next);
    };
  };
  render(settings);
  dialog.showModal();
}
