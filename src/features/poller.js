import { safeErr } from "../lib/safeErr.js";
import { listActiveAlerts, markTriggered } from "../services/alerts.js";
import { getPricesUsd } from "../services/prices.js";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function shouldTrigger({ direction, price, target }) {
  if (direction === "above") return price >= target;
  if (direction === "below") return price <= target;
  return false;
}

export function startAlertPoller({ bot, cfg }) {
  let running = false;
  let stopped = false;
  let backoffMs = 0;

  async function loop() {
    if (running) return;
    running = true;

    console.log("[poller] started", { intervalMs: cfg.POLL_INTERVAL_MS });

    let cycle = 0;
    let lastMemLog = 0;

    while (!stopped) {
      cycle++;
      const started = Date.now();

      try {
        const alerts = await listActiveAlerts({ mongoUri: cfg.MONGODB_URI });
        const coinIds = [...new Set(alerts.map((a) => String(a.coinId)))].filter(Boolean);

        console.log("[poller] cycle", { cycle, alerts: alerts.length, coins: coinIds.length });

        if (coinIds.length) {
          const pr = await getPricesUsd(cfg.COINGECKO_API_BASE_URL, coinIds, { cacheTtlMs: cfg.PRICE_CACHE_TTL_MS });
          const prices = pr?.prices || {};

          let triggered = 0;

          for (const a of alerts) {
            const coinId = String(a.coinId);
            const p = prices[coinId];
            const usd = p?.usd;
            if (typeof usd !== "number") continue;

            // Cooldown guard
            const lastTrigAt = a.lastTriggeredAt ? new Date(a.lastTriggeredAt).getTime() : 0;
            if (lastTrigAt && Date.now() - lastTrigAt < cfg.ALERT_COOLDOWN_MS) continue;

            if (!shouldTrigger({ direction: a.direction, price: usd, target: Number(a.target) })) continue;

            triggered++;

            const msg = [
              "Alert triggered:",
              `${a.name} (${String(a.symbol || "").toUpperCase()})`,
              `Current: $${usd.toLocaleString(undefined, { maximumFractionDigits: 8 })}`,
              `Target: $${Number(a.target).toLocaleString(undefined, { maximumFractionDigits: 8 })} (${a.direction})`,
              p?.usd_24h_change === null || p?.usd_24h_change === undefined
                ? ""
                : `24h: ${p.usd_24h_change.toFixed(2)}%`,
              `As of ${new Date(p.fetchedAt || Date.now()).toISOString()}`
            ]
              .filter(Boolean)
              .join("\n");

            const kb = {
              inline_keyboard: [
                [
                  { text: "Remove this alert", callback_data: `al:rm:${String(a._id)}` },
                  { text: "Add another alert", callback_data: `al:add:${coinId}` }
                ],
                [{ text: "View coin price", callback_data: `price:refresh:${coinId}` }]
              ]
            };

            try {
              await bot.api.sendMessage(Number(a.telegramUserId), msg, { reply_markup: kb });
            } catch (e) {
              console.warn("[poller] notify failed", { userId: a.telegramUserId, err: safeErr(e) });
            }

            try {
              await markTriggered({ mongoUri: cfg.MONGODB_URI, alertId: String(a._id), price: usd });
            } catch (e) {
              console.error("[poller] markTriggered failed", { alertId: String(a._id), err: safeErr(e) });
            }
          }

          console.log("[poller] cycle done", { cycle, triggered });
        }

        backoffMs = 0;
      } catch (e) {
        const err = safeErr(e);
        backoffMs = Math.min(backoffMs ? Math.round(backoffMs * 1.7) : 2000, 20_000);
        console.warn("[poller] cycle failed", { cycle, err, backoffMs });
      }

      const now = Date.now();
      if (now - lastMemLog > 60_000) {
        lastMemLog = now;
        const m = process.memoryUsage();
        console.log("[mem]", {
          rssMB: Math.round(m.rss / 1e6),
          heapUsedMB: Math.round(m.heapUsed / 1e6)
        });
      }

      const elapsed = Date.now() - started;
      const wait = Math.max(1000, cfg.POLL_INTERVAL_MS - elapsed) + backoffMs;
      await sleep(wait);
    }

    running = false;
  }

  loop().catch((e) => {
    running = false;
    console.error("[poller] loop crashed", { err: safeErr(e) });
  });

  return {
    stop: () => {
      stopped = true;
    }
  };
}
