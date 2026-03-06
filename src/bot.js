import { Bot } from "grammy";
import { cfg } from "./lib/config.js";
import { safeErr } from "./lib/safeErr.js";
import { registerCommands } from "./commands/loader.js";
import { buildBotProfile } from "./lib/botProfile.js";

export function createBot(token) {
  const bot = new Bot(token);

  bot.catch((err) => {
    console.error("[bot] middleware error", {
      err: safeErr(err?.error || err),
      updateId: err?.ctx?.update?.update_id
    });
  });

  // Commands first (loader ensures order before catch-all)
  // (Registered in src/index.js via registerCommands)

  // Navigation buttons
  bot.callbackQuery("nav:price", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply("Send /price <symbol>. Example: /price BTC");
  });

  bot.callbackQuery("nav:watchlist", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply("Use /watchlist to view your watchlist.");
  });

  bot.callbackQuery("nav:alerts", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply("Use /alerts to view your alerts.");
  });

  bot.callbackQuery("nav:help", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply("Use /help for full instructions.");
  });

  bot.callbackQuery("nav:cancel", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.reply("Cancelled.");
  });

  // Catch-all: do not swallow slash commands
  bot.on("message:text", async (ctx, next) => {
    const raw = ctx.message?.text || "";
    if (raw.startsWith("/")) return next();

    // Keep it deterministic: this bot is command/button driven.
    await ctx.reply(
      [
        "I can help with crypto prices, watchlists, and alerts.",
        "Try /price BTC or /help."
      ].join("\n")
    );
  });

  // Extra startup info used in logs
  bot.use(async (ctx, next) => {
    ctx.state = ctx.state || {};
    ctx.state.botProfile = buildBotProfile();
    return next();
  });

  // Register commands here too if needed by local usage (index.js also calls it)
  // but keep it idempotent and safe.
  registerCommands(bot).catch((e) => {
    console.error("[bot] registerCommands failed", { err: safeErr(e) });
  });

  return bot;
}
