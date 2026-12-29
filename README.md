# Market Overview

A real-time dashboard for BTC, gold, silver, WTI crude oil and the S&P 500. All data comes from [Hyperliquid](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api). It is an analysis tool: there are no accounts, API keys or orders.

**Open it online:** <https://visualtrail.github.io/market-overview/>

## Start on Windows 11

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Double-click `start.bat`. Your browser opens at <http://localhost:5180>.

Close the window to stop. There is nothing to install or build. If port 5180 is taken, run `set PORT=5190` and then `start.bat` in a Command Prompt.

## Markets

Markets are discovered at every start from `perpDexs` and `allPerpMetas`, over the default DEX and every HIP-3 DEX. On 29 December 2026 this gave:

| Instrument | Market | DEX |
|---|---|---|
| BTC | `BTC` | Default |
| GOLD | `xyz:GOLD` | HIP-3, XYZ |
| SILVER | `xyz:SILVER` | HIP-3, XYZ |
| OIL | `xyz:CL` (WTI) | HIP-3, XYZ |
| SP500 | `xyz:SP500` | HIP-3, XYZ |

- Delisted markets are skipped. If several DEXs list the same symbol, the one with the highest 24h volume is used.
- `SPX` is never used for the S&P 500: on Hyperliquid it is the SPX6900 memecoin.
- If no WTI market is active, Brent is used and the card says so. If nothing matches, the instrument is shown as unavailable.
- Accepted symbols are listed in `js/config.js`.

These are perpetual futures. Their prices follow the underlying market but are not identical to spot, CME or index prices.

## How values are calculated

**Current price** is the last trade, the same price the candles use.

**Rolling 24h change** is Hyperliquid's own: mark price minus `prevDayPx`.

**Daily values** use Hyperliquid's daily candles, which run from 00:00 to 24:00 UTC. That is 02:00 to 02:00 in Vilnius in winter and 03:00 to 03:00 in summer. The timezone setting changes displayed times, not this boundary, so daily levels always match the 1D candles. Daily change is measured from the previous day's close. Daily range % is the range divided by the daily low.

**Distances** to a level are the move needed from the current price, so levels below the price are negative.

**Indicators** are calculated from up to 1000 candles per timeframe and include the forming candle.

| Indicator | Method |
|---|---|
| ATR | True Range smoothed with Wilder's RMA, seeded with the average of the first 14 values |
| RSI | Wilder's RMA of gains and losses |
| EMA | Seeded with the simple average of the first N closes |
| MACD | EMA 12 minus EMA 26, signal is EMA 9 of that line |

Every instrument and timeframe has its own candles and its own ATR, 25 in total. If there is too little history, the value is `n/a`.

**Volatility** compares the current ATR % with its median over the last 100 closed candles of the same timeframe: below 0.8 times is LOW, above 1.25 times is HIGH.

**Trend** is BULLISH when price is above EMA 20 and EMA 50 and EMA 20 is above EMA 50, BEARISH when all three are reversed, otherwise NEUTRAL.

**Market bias.** Each timeframe is scored from six votes: EMA alignment (25 points), trend (20), price vs EMA 50 (15), RSI (15), MACD (15) and price vs EMA 20 (10). RSI is bullish from 55 and bearish to 45. Votes can be partial, for example when EMA 200 disagrees with the other two. The scores are weighted 1D 35%, 4H 30%, 1H 20%, 15M 10%, 5M 5%. At 60% or more a side becomes LONG BIAS or SHORT BIAS, otherwise the result is NEUTRAL / WAIT. The analysis page shows every vote. It describes current conditions and is not a trading signal.

## Chart and theme

The analysis chart shows the previous day high and low as solid grey lines and the day open as a dashed grey line. The price scale always includes them. **Full screen** enlarges the chart; press Esc or the same button to leave. The button at the top right switches between the dark and light theme, and the choice is remembered.

## Live data

- One WebSocket carries all prices and candles. REST is used only for discovery, history and filling gaps after a reconnect.
- LIVE DATA disappears at once when the connection drops, or when an instrument sends nothing for 15 seconds.
- Reconnecting is automatic, after 1 second at first and at most 30. A connection that is open but silent is replaced after about 20 seconds.
- Candles are cached in the browser (IndexedDB), so later starts request only what is missing. Settings are kept in localStorage.
- Hyperliquid limits requests per IP address. If the limit is reached, requests are retried and the header says so.

## Files

```
index.html, css/styles.css     Page and styling
server.mjs, start.bat          Local file server and Windows starter
js/config.js                   Endpoints, instruments, timeframes
js/hyperliquid.js              REST client and WebSocket
js/discovery.js                Market discovery
js/marketData.js               Market data service
js/series.js, indicators.js    Candles and incremental indicators
js/analysis.js                 Daily statistics, levels, volatility, bias
js/settings.js, format.js, cache.js
js/ui/                         Header, dashboard, analysis page, chart, ATR, settings
vendor/                        TradingView Lightweight Charts 5.4.0 (Apache 2.0)
tests/                         Unit tests and live check
```

The browser talks to Hyperliquid directly; `server.mjs` only serves the files.

## Tests

```powershell
npm test
npm run check:live
```

`npm test` compares the calculations with separate textbook implementations. `check:live` does the same with live Hyperliquid candles and takes about half a minute.
