export const REST_URL = 'https://api.hyperliquid.xyz/info';
export const WS_URL = 'wss://api.hyperliquid.xyz/ws';

export const DAY_MS = 86_400_000;

export const TIMEFRAMES = [
  { id: '5m', label: '5M', ms: 300_000 },
  { id: '15m', label: '15M', ms: 900_000 },
  { id: '1h', label: '1H', ms: 3_600_000 },
  { id: '4h', label: '4H', ms: 14_400_000 },
  { id: '1d', label: '1D', ms: DAY_MS },
];
export const TF_BY_ID = Object.fromEntries(TIMEFRAMES.map((t) => [t.id, t]));

/** Bars requested per timeframe. Enough for EMA 200 to converge to within 0.05% of its seed error. */
export const HISTORY_BARS = 1000;
/** Hyperliquid pushes asset context about once a second, even in quiet markets. */
export const STALE_AFTER_MS = 15_000;

/**
 * Accepted base symbols per instrument, best first. A symbol is compared after removing the
 * "dex:" prefix, and must match exactly. `note` is shown in the UI whenever that symbol is used,
 * so a substitute is never silent.
 *
 * "SPX" is deliberately absent: on Hyperliquid it is the SPX6900 memecoin, not the S&P 500.
 * "OIL" is absent because the name does not say which crude it tracks.
 */
export const INSTRUMENTS = [
  { key: 'BTC', name: 'Bitcoin', symbols: [{ s: 'BTC' }] },
  { key: 'GOLD', name: 'Gold', symbols: [{ s: 'GOLD' }, { s: 'XAU' }, { s: 'XAUUSD' }] },
  { key: 'SILVER', name: 'Silver', symbols: [{ s: 'SILVER' }, { s: 'XAG' }, { s: 'XAGUSD' }] },
  {
    key: 'OIL',
    name: 'WTI crude oil',
    symbols: [
      { s: 'CL' }, { s: 'WTI' }, { s: 'USOIL' }, { s: 'WTIOIL' },
      { s: 'BRENTOIL', note: 'Brent crude: no active WTI market' },
      { s: 'BRENT', note: 'Brent crude: no active WTI market' },
    ],
  },
  {
    key: 'SP500',
    name: 'S&P 500',
    symbols: [
      { s: 'SP500' },
      { s: 'US500', note: 'Alternate S&P 500 contract, price scale may differ' },
      { s: 'USA500', note: 'Alternate S&P 500 contract, price scale may differ' },
    ],
  },
];
