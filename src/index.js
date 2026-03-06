import "dotenv/config";

import { run } from "@grammyjs/runner";

import { cfg } from "./lib/config.js";
import { safeErr } from "./lib/safeErr.js";
import { createBot } from "./bot.js";
import { ensureIndexes } from "./lib/db.js";
import { registerCommands } from "./commands/loader.js";
import { startAlertPoller } from "./features/poller.js";
import { buildBotProfile } from "./lib/botProfile.js";

process.on("unhandledRejection", (r) => {
  console.error("[proc] UnhandledRejection", { err: safeErr(r) });
  process.exit(1);
});
process.on("uncaughtException", (e) => {
  console.error("[proc] UncaughtException", { err: safeErr(e) });
  process.exit(1);
});

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function boot() {
  console.log("[boot] starting", {
    nodeEnv: process.env.NODE_ENV || "",
    tokenSet: !!cfg.TELEGRAM_BOT_TOKEN,
    mongoSet: !!cfg.MONGODB_URI,
    coingeckoBase: cfg.COINGECKO_API_BASE_URL
  });

  if (!cfg.TELEGRAM_BOT_TOKEN) {
    console.error("TELEGRAM_BOT_TOKEN is required. Add it to your env and redeploy.");
    process.exit(1);
  }

  if (!cfg.MONGODB_URI) {
    console.error("MONGODB_URI is required for watchlists/alerts. Add it to your env and redeploy.");
    process.exit(1);
  }

  console.log("[boot] bot profile", { profile: buildBotProfile().slice(0, 250) + "…" });

  await ensureIndexes(cfg.MONGODB_URI);

  const bot = createBot(cfg.TELEGRAM_BOT_TOKEN);

  // Init to populate bot info for mention rules and getUsername.
  try {
    await bot.init();
  } catch (e) {
    console.warn("[boot] bot.init failed", { err: safeErr(e) });
  }

  // Register commands before anything else
  await registerCommands(bot);

  try {
    await bot.api.setMyCommands([
      { command: "start", description: "Welcome + shortcuts" },
      { command: "help", description: "How to use the bot" },
      { command: "price", description: "Lookup a crypto price" },
      { command: "watchlist", description: "Show your watchlist" },
      { command: "watchlist_add", description: "Add a coin to your watchlist" },
      { command: "watchlist_remove", description: "Remove a coin from your watchlist" },
      { command: "alerts", description: "List your alerts" },
      { command: "alert_add", description: "Create a price alert" },
      { command: "alert_remove", description: "Remove an alert by id" },
      { command: "alert_remove_coin", description: "Remove all alerts for a coin" }
    ]);
  } catch (e) {
    console.warn("[boot] setMyCommands failed", { err: safeErr(e) });
  }

  // Webhook cleanup to avoid 409 conflicts with old deployments
  try {
    await bot.api.deleteWebhook({ drop_pending_updates: true });
  } catch (e) {
    console.warn("[boot] deleteWebhook failed", { err: safeErr(e) });
  }

  // Start poller (background alerts)
  const poller = startAlertPoller({ bot, cfg });

  let runner = null;
  let backoff = 2000;
  const maxBackoff = 20_000;

  // Polling with retries (handles 409 overlap)
  while (true) {
    try {
      console.log("[boot] starting polling");
      runner = run(bot, { concurrency: 1 });
      await runner.isRunning();
      console.log("[boot] polling started");
      break;
    } catch (e) {
      const err = safeErr(e);
      console.warn("[boot] polling start failed", { err, backoff });
      await sleep(backoff);
      backoff = Math.min(Math.round(backoff * 1.6), maxBackoff);
    }
  }

  // Best-effort graceful shutdown
  const stop = async () => {
    console.log("[boot] stopping");
    try {
      poller?.stop?.();
    } catch {}
    try {
      await runner?.stop?.();
    } catch {}
    process.exit(0);
  };

  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

boot().catch((e) => {
  console.error("[boot] fatal", { err: safeErr(e) });
  process.exit(1);
});
