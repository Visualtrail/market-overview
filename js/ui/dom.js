export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Views are built once. Afterwards only the changed text is written to elements marked data-k,
 * so ticks never disturb focus, selection or a click in progress.
 */
export class Binder {
  constructor(root) {
    this.nodes = new Map();
    for (const el of root.querySelectorAll('[data-k]')) {
      const list = this.nodes.get(el.dataset.k) ?? [];
      list.push(el);
      this.nodes.set(el.dataset.k, list);
    }
  }
  set(key, text, tone) {
    for (const el of this.nodes.get(key) ?? []) {
      if (el.textContent !== String(text)) el.textContent = text;
      if (tone !== undefined && el.dataset.tone !== tone) el.dataset.tone = tone;
    }
  }
  each(key, fn) { for (const el of this.nodes.get(key) ?? []) fn(el); }
}

export const TREND_TONE = { BULLISH: 'up', BEARISH: 'down', NEUTRAL: 'flat' };
export const BIAS_TONE = { 'LONG BIAS': 'up', 'SHORT BIAS': 'down', 'NEUTRAL / WAIT': 'flat' };
export const VOL_TONE = { LOW: 'low', NORMAL: 'normal', HIGH: 'high' };

export const segmented = (name, label, options, selected) => `
  <div class="segmented" role="group" aria-label="${esc(label)}" data-seg="${name}">
    ${options.map((o) => `<button type="button" value="${esc(o.value)}" aria-pressed="${o.value === selected}">${esc(o.label)}</button>`).join('')}
  </div>`;

export function onSegment(root, name, fn) {
  const box = root.querySelector(`[data-seg="${name}"]`);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    for (const x of box.children) x.setAttribute('aria-pressed', String(x === b));
    fn(b.value);
  });
}
