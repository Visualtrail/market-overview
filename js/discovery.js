import { INSTRUMENTS } from './config.js';
import { info } from './hyperliquid.js';

export const baseSymbol = (coin) => coin.slice(coin.indexOf(':') + 1).toUpperCase();
export const dexOf = (coin) => (coin.includes(':') ? coin.slice(0, coin.indexOf(':')) : '');

/**
 * Flatten allPerpMetas (one entry per DEX, default DEX first) into markets.
 * HIP-3 markets already carry their "dex:" prefix in the name.
 */
export function flattenMetas(metas) {
  return metas.flatMap((m) => (m?.universe ?? []).map((a) => ({
    coin: a.name,
    dex: dexOf(a.name),
    szDecimals: a.szDecimals,
    maxLeverage: a.maxLeverage,
    active: !a.isDelisted,
  })));
}

/**
 * Active candidates for one instrument, best symbol first, then by 24h volume.
 * Volume only matters when two DEXs list the same symbol.
 */
export function candidates(instrument, markets, volumes = {}) {
  const rank = (m) => instrument.symbols.findIndex((x) => x.s === baseSymbol(m.coin));
  return markets
    .filter((m) => m.active && rank(m) >= 0)
    .sort((a, b) => rank(a) - rank(b) || (volumes[b.coin] ?? 0) - (volumes[a.coin] ?? 0))
    .map((m) => ({ ...m, note: instrument.symbols[rank(m)].note ?? null }));
}

export async function discoverMarkets(opts) {
  const [dexs, metas] = await Promise.all([info({ type: 'perpDexs' }, opts), info({ type: 'allPerpMetas' }, opts)]);
  const dexNames = Object.fromEntries(dexs.filter(Boolean).map((d) => [d.name, d.fullName]));
  const markets = flattenMetas(metas);

  // Ask for volumes only on the DEXs where the best symbol is listed more than once.
  const contested = new Set();
  for (const i of INSTRUMENTS) {
    const c = candidates(i, markets);
    const top = c.filter((m) => baseSymbol(m.coin) === baseSymbol(c[0].coin));
    if (top.length > 1) for (const m of top) contested.add(m.dex);
  }
  const volumes = {};
  for (const dex of contested) {
    const [meta, ctxs] = await info({ type: 'metaAndAssetCtxs', dex }, opts);
    meta.universe.forEach((a, k) => { volumes[a.name] = +ctxs[k].dayNtlVlm; });
  }

  return Object.fromEntries(INSTRUMENTS.map((i) => {
    const best = candidates(i, markets, volumes)[0];
    if (best) return [i.key, { market: { ...best, dexName: best.dex ? dexNames[best.dex] ?? best.dex : 'Hyperliquid' } }];
    const delisted = markets.filter((m) => !m.active && i.symbols.some((x) => x.s === baseSymbol(m.coin))).map((m) => m.coin);
    return [i.key, {
      market: null,
      reason: delisted.length ? `Hyperliquid has only delisted markets for it: ${delisted.join(', ')}.` : 'Hyperliquid lists no matching market.',
    }];
  }));
}
