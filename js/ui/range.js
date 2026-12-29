/** The day's range drawn over the previous day's range, on one price scale. */
export const rangeHtml = (k) => `
  <div class="range" data-k="${k}" role="img">
    <i class="range-prev"></i><i class="range-day"></i><i class="range-open"></i><i class="range-price"></i>
  </div>`;

export function updateRange(binder, k, d, fmt) {
  binder.each(k, (el) => {
    const pts = [d.high, d.low, d.pdh, d.pdl, d.price].filter((v) => v != null);
    const ok = d.pdh != null && d.pdl != null && d.price != null;
    el.classList.toggle('empty', !ok);
    if (!ok) return;
    const min = Math.min(...pts);
    const span = Math.max(...pts) - min || 1;
    const at = (v) => ((v - min) / span) * 100;
    const [prev, day, open, price] = el.children;
    const band = (n, lo, hi) => { n.style.left = `${at(lo)}%`; n.style.width = `${Math.max(0.5, at(hi) - at(lo))}%`; };
    band(prev, d.pdl, d.pdh);
    day.hidden = open.hidden = d.low == null;
    if (d.low != null) { band(day, d.low, d.high); open.style.left = `${at(d.open)}%`; }
    price.style.left = `${at(price && d.price)}%`;
    const label = `Previous day ${fmt(d.pdl)} to ${fmt(d.pdh)}. Today ${fmt(d.low)} to ${fmt(d.high)}, open ${fmt(d.open)}. Price ${fmt(d.price)}.`;
    if (el.title !== label) { el.title = label; el.setAttribute('aria-label', label); }
  });
}
