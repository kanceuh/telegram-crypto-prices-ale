import { safeErr } from "../lib/safeErr.js";

function trimSlash(u) {
  u = String(u || "");
  while (u.endsWith("/")) u = u.slice(0, -1);
  return u;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function withTimeout(ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return { signal: ctrl.signal, clear: () => clearTimeout(t) };
}

async function fetchJson(url, { timeoutMs = 15_000, retries = 1 } = {}) {
  const started = Date.now();
  let attempt = 0;

  while (true) {
    attempt++;
    const { signal, clear } = withTimeout(timeoutMs);
    try {
      console.log("[coingecko] ->", { url, attempt });
      const r = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "CryptoWatchBot/1.0"
        },
        signal
      });

      const text = await r.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }

      const ms = Date.now() - started;

      if (!r.ok) {
        const msg = json?.error || json?.status?.error_message || json?.message || text || "HTTP_ERROR";
        console.warn("[coingecko] <- fail", { status: r.status, ms, attempt, err: String(msg).slice(0, 200) });

        if ((r.status === 429 || r.status >= 500) && attempt <= retries) {
          await sleep(400 * attempt);
          continue;
        }

        const e = new Error(String(msg));
        e.status = r.status;
        e.body = json;
        throw e;
      }

      console.log("[coingecko] <- ok", { status: r.status, ms, attempt });
      return json;
    } catch (e) {
      clear();
      const msg = safeErr(e);
      const ms = Date.now() - started;
      console.warn("[coingecko] <- exception", { ms, attempt, err: msg });

      const retryable = e?.name === "AbortError" || e?.status === 429 || (e?.status >= 500 && e?.status < 600);
      if (retryable && attempt <= retries) {
        await sleep(400 * attempt);
        continue;
      }
      throw e;
    } finally {
      clear();
    }
  }
}

export async function cgSearch(baseUrl, query) {
  const base = trimSlash(baseUrl);
  const url = base + "/search?query=" + encodeURIComponent(String(query || "").trim());
  return fetchJson(url, { timeoutMs: 12_000, retries: 1 });
}

export async function cgSimplePrice(baseUrl, coinIds) {
  const base = trimSlash(baseUrl);
  const ids = Array.isArray(coinIds) ? coinIds.filter(Boolean) : [];
  if (!ids.length) return {};

  const url =
    base +
    "/simple/price?ids=" +
    encodeURIComponent(ids.join(",")) +
    "&vs_currencies=usd&include_24hr_change=true";

  return fetchJson(url, { timeoutMs: 12_000, retries: 1 });
}
