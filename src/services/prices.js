import { TtlCache } from "../lib/cache.js";
import { safeErr } from "../lib/safeErr.js";
import { cgSearch, cgSimplePrice } from "./coingecko.js";

const symbolCache = new TtlCache({ ttlMs: 12 * 60 * 60_000, max: 20_000 });
const priceCache = new TtlCache({ ttlMs: 30_000, max: 20_000 });

export function normalizeSymbol(s) {
  return String(s || "")
    .trim()
    .replace(/^\$+/, "")
    .replace(/[^a-zA-Z0-9\-\s]/g, "")
    .trim();
}

function pickTopCoins(searchJson, limit = 5) {
  const coins = Array.isArray(searchJson?.coins) ? searchJson.coins : [];
  return coins
    .slice(0, limit)
    .map((c) => ({
      coinId: String(c?.id || ""),
      symbol: String(c?.symbol || "").toUpperCase(),
      name: String(c?.name || "")
    }))
    .filter((c) => c.coinId && c.symbol && c.name);
}

export async function resolveCoin(baseUrl, query, { cacheTtlMs = 12 * 60 * 60_000 } = {}) {
  const q = normalizeSymbol(query);
  if (!q) return { ok: false, reason: "missing" };

  const key = q.toLowerCase();
  const cached = symbolCache.get(key);
  if (cached) return { ok: true, ...cached, fromCache: true, stale: false };

  try {
    const json = await cgSearch(baseUrl, q);
    const top = pickTopCoins(json, 6);

    if (!top.length) return { ok: false, reason: "not_found" };

    // Heuristic: exact symbol match wins if present.
    const exact = top.find((c) => c.symbol.toLowerCase() === q.toLowerCase());
    const chosen = exact || top[0];

    const out = { coinId: chosen.coinId, symbol: chosen.symbol, name: chosen.name };
    symbolCache.set(key, out, cacheTtlMs);

    // If ambiguous, provide options.
    const ambiguous = top.length > 1 && !exact;

    return { ok: true, ...out, ambiguous, options: top, fromCache: false, stale: false };
  } catch (e) {
    console.warn("[resolveCoin] failed", { q, err: safeErr(e) });
    return { ok: false, reason: "api_down" };
  }
}

export async function getPricesUsd(baseUrl, coinIds, { cacheTtlMs = 30_000 } = {}) {
  const ids = Array.isArray(coinIds) ? coinIds.filter(Boolean) : [];
  const now = Date.now();

  const result = {};
  const missing = [];

  for (const id of ids) {
    const cached = priceCache.get(id);
    if (cached) {
      result[id] = { ...cached, fromCache: true, stale: false };
    } else {
      missing.push(id);
    }
  }

  if (!missing.length) return { ok: true, prices: result, fetchedAt: new Date(now), partial: false };

  try {
    const json = await cgSimplePrice(baseUrl, missing);

    for (const id of missing) {
      const row = json?.[id];
      const usd = row?.usd;
      const ch = row?.usd_24h_change;

      if (typeof usd === "number") {
        const v = {
          usd,
          usd_24h_change: typeof ch === "number" ? ch : null,
          fetchedAt: new Date(now)
        };
        priceCache.set(id, v, cacheTtlMs);
        result[id] = { ...v, fromCache: false, stale: false };
      }
    }

    return { ok: true, prices: result, fetchedAt: new Date(now), partial: Object.keys(result).length !== ids.length };
  } catch (e) {
    console.warn("[getPricesUsd] failed", { err: safeErr(e), missingCount: missing.length });

    // Fallback: use stale cache if present.
    for (const id of missing) {
      const cached = priceCache.get(id);
      if (cached) {
        result[id] = { ...cached, fromCache: true, stale: true };
      }
    }

    const hasAny = Object.keys(result).length > 0;
    return { ok: hasAny, prices: result, fetchedAt: new Date(now), partial: true, apiDown: true };
  }
}

export function getCachedPrice(coinId) {
  return priceCache.get(String(coinId || ""));
}
