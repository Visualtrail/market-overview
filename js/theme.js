// Loaded before the page is drawn, so the saved theme never flashes in the wrong colours.
(() => {
  let theme = null;
  try { theme = JSON.parse(localStorage.getItem('market-overview.settings.v1'))?.theme; } catch { /* default */ }
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
})();
