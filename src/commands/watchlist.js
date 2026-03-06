import { InlineKeyboard } from "grammy";
import { cfg } from "../lib/config.js";
import { shouldThrottle } from "../lib/rateLimit.js";
import { resolveCoin, getPricesUsd } from "../services/prices.js";
import { addToWatchlist, removeFromWatchlist, listWatchlist } from "../services/watchlists.js";

function fmtUsd(n) {
  return "$" + Number(n).toLocaleString(undefined, { maximumFractionDigits: 8 });
}

export default function register(bot) {
  bot.command("watchlist", async (ctx) => {
    const userId = ctx.from?.id;
    const chatId = ctx.chat?.id;
    if (!userId || !chatId) return;

    const items = await listWatchlist({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId });
    if (!items.length) {
      await ctx.reply("Your watchlist is empty. Try /watchlist_add BTC");
      return;
    }

    const coinIds = items.map((i) => String(i.coinId));
    const pr = await getPricesUsd(cfg.COINGECKO_API_BASE_URL, coinIds, { cacheTtlMs: cfg.PRICE_CACHE_TTL_MS });
    const prices = pr?.prices || {};

    const lines = ["Your watchlist:"];
    for (const it of items) {
      const row = prices[String(it.coinId)];
      if (row?.usd !== undefined) {
        const ch = typeof row.usd_24h_change === "number" ? ` (${row.usd_24h_change.toFixed(2)}%)` : "";
        const stale = row.stale ? " [stale]" : row.fromCache ? " [cache]" : "";
        lines.push(`${it.name} (${String(it.symbol).toUpperCase()}): ${fmtUsd(row.usd)}${ch}${stale}`);
      } else {
        lines.push(`${it.name} (${String(it.symbol).toUpperCase()}): (no price)`);
      }
    }

    const kb = new InlineKeyboard().text("Refresh all", "wl:refreshall");

    // Per coin actions (limit to avoid huge keyboards)
    for (const it of items.slice(0, 8)) {
      kb.row()
        .text(`View ${String(it.symbol).toUpperCase()}`, `price:refresh:${String(it.coinId)}`)
        .text("Remove", `wl:rm:${String(it.coinId)}`);
    }

    await ctx.reply(lines.join("\n"), { reply_markup: kb });
  });

  bot.command("watchlist_add", async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const arg = (ctx.message?.text || "").split(" ").slice(1).join(" ").trim();
    if (!arg) {
      await ctx.reply(["Usage: /watchlist_add <symbol>", "Example: /watchlist_add ETH"].join("\n"));
      return;
    }

    const res = await resolveCoin(cfg.COINGECKO_API_BASE_URL, arg, { cacheTtlMs: cfg.RESOLVE_CACHE_TTL_MS });
    if (!res.ok) {
      await ctx.reply("I couldn't resolve that symbol right now. Please try again.");
      return;
    }

    await addToWatchlist({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, coin: res });
    await ctx.reply(`Added ${res.name} (${res.symbol}) to your watchlist.`);
  });

  bot.command("watchlist_remove", async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const arg = (ctx.message?.text || "").split(" ").slice(1).join(" ").trim();
    if (!arg) {
      await ctx.reply(["Usage: /watchlist_remove <symbol>", "Example: /watchlist_remove ETH"].join("\n"));
      return;
    }

    const res = await resolveCoin(cfg.COINGECKO_API_BASE_URL, arg, { cacheTtlMs: cfg.RESOLVE_CACHE_TTL_MS });
    if (!res.ok) {
      await ctx.reply("I couldn't resolve that symbol right now. Please try again.");
      return;
    }

    await removeFromWatchlist({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, coinId: res.coinId });
    await ctx.reply(`Removed ${res.name} (${res.symbol}) from your watchlist.`);
  });

  bot.callbackQuery("wl:refreshall", async (ctx) => {
    const userId = ctx.from?.id;
    const chatId = ctx.chat?.id;
    if (!userId || !chatId) return;

    await ctx.answerCallbackQuery();

    const throttleKey = `wl:refreshall:${chatId}:${userId}`;
    if (shouldThrottle(throttleKey, cfg.USER_THROTTLE_MS)) {
      await ctx.reply("Please wait a moment before refreshing again.");
      return;
    }

    await ctx.reply("Refreshing your watchlist…");
    await ctx.api.sendMessage(chatId, "Use /watchlist to view updated prices.");
  });
}
