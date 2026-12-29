import { analyze } from './analysis.js';
import { INSTRUMENTS } from './config.js';
import { MarketData } from './marketData.js';
import { loadSettings, saveSettings } from './settings.js';
import { Dashboard } from './ui/dashboard.js';
import { Detail } from './ui/detail.js';
import { Header } from './ui/header.js';
import { openSettings } from './ui/settingsPanel.js';

const RENDER_MS = 250; // screen updates per market update burst, at most four a second
const $ = (id) => document.getElementById(id);

const app = {
  settings: loadSettings(),
  view: null,
  analysis: (inst, now) => (inst.market && inst.price != null ? analyze(inst, app.settings, now) : null),
  patchSettings(patch) {
    app.settings = { ...app.settings, ...patch };
    saveSettings(app.settings);
  },
  toggleTheme() {
    const theme = app.settings.theme === 'light' ? 'dark' : 'light';
    app.patchSettings({ theme });
    document.documentElement.dataset.theme = theme;
    app.view?.themeChanged?.();
    render();
  },
  openSettings: () => openSettings($('settings'), app.settings, (next) => {
    app.patchSettings(next);
    app.chartTf = null;
    app.data.setParams(app.settings);
    route();
  }),
};

let scheduled = false;
let lastRender = 0;
function render() {
  scheduled = false;
  lastRender = Date.now();
  header.update(lastRender);
  app.view?.update(lastRender);
}
function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(render, Math.max(0, RENDER_MS - (Date.now() - lastRender)));
}

function route() {
  const key = location.hash.replace(/^#\/?/, '').toUpperCase();
  app.view?.destroy();
  app.view = null;
  const known = INSTRUMENTS.some((i) => i.key === key);
  app.view = known ? new Detail($('view'), app, key) : new Dashboard($('view'), app);
  document.title = known ? `${key} | Market Overview` : 'Market Overview';
  render();
}

app.data = new MarketData(app.settings, schedule);
const header = new Header($('header'), $('alerts'), app);
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
route();
setInterval(schedule, 1000); // clock, data age and stale check
app.data.start();

window.marketOverview = app; // for inspection in the browser console
