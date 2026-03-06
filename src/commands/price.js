import { InlineKeyboard } from "grammy";
import { cfg } from "../lib/config.js";
import { safeErr } from "../lib/safeErr.js";
import { shouldThrottle } from "../lib/rateLimit.js";
import { resolveCoin, getPricesUsd } from "../services/prices.js";
import { isInWatchlist, addToWatchlist, removeFromWatchlist } from "../services/watchlists.js";

function fmtUsd(n) {
  return "$" + Number(n).toLocaleString(undefined, { maximumFractionDigits: 8 });
}

function priceText({ coin, priceRow, label }) {
  const ts = priceRow?.fetchedAt ? new Date(priceRow.fetchedAt) : new Date();
  const ch = priceRow?.usd_24h_change;

  const changeLine = typeof ch === "number" ? `24h: ${ch.toFixed(2)}%` : "24h: n/a";

  const cacheLine =
    label === "stale"
      ? "Data source: cache (stale due to API issues)"
      : label === "cache"
        ? "Data source: cache"
        : "Data source: live";

  return [
    `${coin.name} (${coin.symbol})`,
    `USD: ${fmtUsd(priceRow.usd)}`,
    changeLine,
    `As of ${ts.toISOString()}`,
    cacheLine
  ].join("\n");
}

async function renderPriceMessage(ctx, { coinId, symbolQuery, forceRefresh = false }) {
  const userId = ctx.from?.id;
  const chatId = ctx.chat?.id;
  if (!userId || !chatId) return;

  const throttleKey = `price:${chatId}:${userId}`;
  if (shouldThrottle(throttleKey, cfg.USER_THROTTLE_MS)) {
    await ctx.reply("Please wait a moment before requesting another price.");
    return;
  }

  let coin = null;
  if (coinId) {
    // For coinId-only actions (refresh/view alerts), keep symbol/name minimal.
    coin = { coinId: String(coinId), symbol: "", name: String(coinId) };
  } else {
    const res = await resolveCoin(cfg.COINGECKO_API_BASE_URL, symbolQuery, { cacheTtlMs: cfg.RESOLVE_CACHE_TTL_MS });
    if (!res.ok) {
      if (res.reason === "missing") {
        await ctx.reply(["Usage: /price <symbol>", "Example: /price BTC"].join("\n"));
        return;
      }
      if (res.reason === "not_found") {
        await ctx.reply("I couldn't find that symbol. Try something like BTC, ETH, SOL.");
        return;
      }
      await ctx.reply("Price API is currently unavailable. Please try again soon.");
      return;
    }

    if (res.ambiguous && Array.isArray(res.options) && res.options.length) {
      const kb = new InlineKeyboard();
      for (const opt of res.options.slice(0, 6)) {
        kb.text(`${opt.name} (${opt.symbol})`, `coin:pick:${opt.coinId}`).row();
      }
      kb.text("Cancel", "nav:cancel");

      await ctx.reply("Which one did you mean?", { reply_markup: kb });
      return;
    }

    coin = { coinId: res.coinId, symbol: res.symbol, name: res.name };
  }

  const pr = await getPricesUsd(cfg.COINGECKO_API_BASE_URL, [coin.coinId], { cacheTtlMs: cfg.PRICE_CACHE_TTL_MS });
  const row = pr?.prices?.[coin.coinId];

  if (!row || typeof row.usd !== "number") {
    await ctx.reply("Price API is currently unavailable. Please try again soon.");
    return;
  }

  // If coin came from coinId-only, we still want to display real name/symbol.
  if (!coin.symbol || !coin.name || coin.name === coin.coinId) {
    const r2 = await resolveCoin(cfg.COINGECKO_API_BASE_URL, coin.coinId, { cacheTtlMs: cfg.RESOLVE_CACHE_TTL_MS });
    if (r2.ok) coin = { coinId: coin.coinId, symbol: r2.symbol, name: r2.name };
  }

  let label = "live";
  if (row.stale) label = "stale";
  else if (row.fromCache) label = "cache";

  let inWl = false;
  try {
    inWl = await isInWatchlist({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, coinId: coin.coinId });
  } catch (e) {
    console.warn("[price] watchlist state failed", { err: safeErr(e) });
  }

  const kb = new InlineKeyboard()
    .text("Refresh", `price:refresh:${coin.coinId}`)
    .row();

  if (inWl) kb.text("Remove from watchlist", `wl:rm:${coin.coinId}`);
  else kb.text("Add to watchlist", `wl:add:${coin.coinId}`);

  kb.row().text("Add alert", `al:add:${coin.coinId}`).text("View alerts", `al:view:${coin.coinId}`);

  await ctx.reply(priceText({ coin, priceRow: row, label }), { reply_markup: kb });
}

export default function register(bot) {
  bot.command("price", async (ctx) => {
    const text = ctx.message?.text || "";
    const arg = text.split(" ").slice(1).join(" ").trim();
    if (!arg) {
      await ctx.reply(["Usage: /price <symbol>", "Examples:", "/price BTC", "/price ETH"].join("\n"));
      return;
    }

    await renderPriceMessage(ctx, { symbolQuery: arg });
  });

  bot.callbackQuery(/^price:refresh:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const coinId = String(ctx.match?.[1] || "");
    if (!coinId) return;
    await renderPriceMessage(ctx, { coinId, forceRefresh: true });
  });

  bot.callbackQuery(/^coin:pick:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const coinId = String(ctx.match?.[1] || "");
    if (!coinId) return;
    await renderPriceMessage(ctx, { coinId });
  });

  bot.callbackQuery(/^wl:add:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const coinId = String(ctx.match?.[1] || "");
    const userId = ctx.from?.id;
    if (!coinId || !userId) return;

    const res = await resolveCoin(cfg.COINGECKO_API_BASE_URL, coinId, { cacheTtlMs: cfg.RESOLVE_CACHE_TTL_MS });
    if (!res.ok) {
      await ctx.reply("I couldn't resolve that coin right now. Please try again.");
      return;
    }

    await addToWatchlist({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, coin: res });
    await ctx.reply(`Added ${res.name} (${res.symbol}) to your watchlist.`);
  });

  bot.callbackQuery(/^wl:rm:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const coinId = String(ctx.match?.[1] || "");
    const userId = ctx.from?.id;
    if (!coinId || !userId) return;

    await removeFromWatchlist({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, coinId });
    await ctx.reply("Removed from your watchlist.");
  });
}
