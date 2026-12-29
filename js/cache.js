/** Candle cache in IndexedDB. Every failure is harmless: the app then loads full history. */
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('market-overview', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('candles');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
let db;
async function tx(mode, fn) {
  db ??= open();
  const store = (await db).transaction('candles', mode).objectStore('candles');
  return new Promise((res, rej) => {
    const r = fn(store);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export const readBars = (key) => tx('readonly', (s) => s.get(key)).catch(() => null);
export const writeBars = (key, bars) => tx('readwrite', (s) => s.put(bars, key)).catch(() => null);
