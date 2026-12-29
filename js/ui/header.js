import { clock, dateTime } from '../format.js';
import { Binder, esc } from './dom.js';

export class Header {
  constructor(root, alerts, app) {
    this.app = app;
    this.alerts = alerts;
    root.innerHTML = `
      <div class="brand"><a href="#/"><img src="favicon.svg" alt="" width="30" height="30"><h1>MARKET OVERVIEW</h1></a></div>
      <div class="now"><strong data-k="time"></strong><span data-k="date"></span></div>
      <dl class="status">
        <div class="live"><dt>Data</dt><dd data-k="live"></dd></div>
        <div><dt>Hyperliquid</dt><dd data-k="api"></dd></div>
        <div><dt>WebSocket</dt><dd data-k="ws"></dd></div>
        <div><dt>Auto-reconnect</dt><dd data-k="re"></dd></div>
        <div><dt>Last update</dt><dd data-k="last"></dd></div>
      </dl>
      <div class="header-actions"><button type="button" class="ghost" data-theme-toggle data-k="theme"></button>
      <button type="button" class="ghost" data-open-settings>Settings</button></div>`;
    root.querySelector('[data-theme-toggle]').onclick = () => app.toggleTheme();
    root.querySelector('[data-open-settings]').onclick = () => app.openSettings();
    this.b = new Binder(root);
    this.alertText = '';
  }

  update(now) {
    const { b, app: { data, settings: { timezone: tz } } } = this;
    const h = data.health(now);
    const s = h.socket;
    b.set('theme', this.app.settings.theme === 'light' ? 'Dark theme' : 'Light theme');
    b.set('time', clock(now, tz));
    b.set('date', `${dateTime(now, tz, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${tz}`);

    const [live, tone] = h.live ? ['LIVE DATA', 'up'] : h.everLive ? ['STALE DATA', 'down'] : ['CONNECTING', 'flat'];
    b.set('live', live, tone);

    const d = data.discovery;
    if (d.status === 'error' || (data.rest.error && !data.rest.lastOk)) b.set('api', 'Not reachable', 'down');
    else if (d.status === 'loading') b.set('api', 'Finding markets', 'flat');
    else if (data.rest.error) b.set('api', 'Retrying requests', 'flat');
    else if (h.loaded < h.total) b.set('api', `Loading history ${h.loaded}/${h.total}`, 'flat');
    else b.set('api', 'Connected', 'up');

    b.set('ws', { open: 'Connected', connecting: 'Connecting', closed: 'Disconnected' }[s.status], { open: 'up', connecting: 'flat', closed: 'down' }[s.status]);
    if (s.nextRetryAt) b.set('re', `Attempt ${s.attempt} in ${Math.max(0, Math.ceil((s.nextRetryAt - now) / 1000))} s`, 'flat');
    else if (s.status === 'connecting' && s.connects) b.set('re', 'Reconnecting now', 'flat');
    else b.set('re', s.connects > 1 ? `On, reconnected ${s.connects - 1}x` : 'On', '');
    const age = data.lastUpdate == null ? null : Math.max(0, Math.round((now - data.lastUpdate) / 1000));
    b.set('last', age == null ? 'None yet' : age < 2 ? clock(data.lastUpdate, tz) : `${clock(data.lastUpdate, tz)} (${age} s ago)`, h.everLive && !h.live ? 'down' : '');

    const msgs = [];
    if (d.status === 'error') msgs.push(`Could not find the markets: ${d.error}. Trying again every 30 seconds.`);
    if (h.everLive && !h.live) {
      const all = h.stale.length === data.instruments.filter((i) => i.market).length;
      msgs.push(`Prices are not live. ${all ? 'All instruments have' : `${h.stale.map((i) => i.key).join(', ')} ${h.stale.length > 1 ? 'have' : 'has'}`} stopped updating, so the values shown are the last ones received.`);
    }
    for (const i of h.unavailable) msgs.push(`${i.key} is unavailable. ${i.reason}`);
    if (h.failed) msgs.push(`${h.failed} candle ${h.failed > 1 ? 'histories' : 'history'} could not be loaded: ${data.rest.error ?? 'unknown error'}. Trying again every 30 seconds.`);
    const text = msgs.join('\n');
    if (text !== this.alertText) {
      this.alertText = text;
      this.alerts.innerHTML = msgs.map((m) => `<p>${esc(m)}</p>`).join('');
    }
  }
}
