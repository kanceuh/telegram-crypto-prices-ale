import { InlineKeyboard } from "grammy";
import { cfg } from "../lib/config.js";
import { resolveCoin } from "../services/prices.js";
import {
  createAlert,
  listAlerts,
  removeAlertById,
  removeAlertsByCoin
} from "../services/alerts.js";
import {
  startAlertFlow,
  setDirection,
  getState,
  clearFlow
} from "../features/alertFlow.js";

function parseDirection(s) {
  const v = String(s || "").trim().toLowerCase();
  if (v === "above" || v === "up") return "above";
  if (v === "below" || v === "down") return "below";
  return "";
}

function parseTarget(s) {
  const v = Number(String(s || "").trim());
  if (!Number.isFinite(v) || v <= 0) return null;
  return v;
}

function fmtUsd(n) {
  return "$" + Number(n).toLocaleString(undefined, { maximumFractionDigits: 8 });
}

export default function register(bot) {
  bot.command("alerts", async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const rows = await listAlerts({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId });
    if (!rows.length) {
      await ctx.reply("You have no alerts. Try /alert_add BTC above 70000");
      return;
    }

    const lines = ["Your alerts:"];
    const kb = new InlineKeyboard();

    for (const a of rows.slice(0, 20)) {
      const status = a.isActive ? "active" : "inactive";
      lines.push(
        `${String(a._id)} | ${a.name} (${String(a.symbol).toUpperCase()}) ${a.direction} ${fmtUsd(a.target)} | ${status} | created ${new Date(a.createdAt).toISOString()}`
      );
      if (a.isActive) kb.row().text(`Remove ${String(a.symbol).toUpperCase()}`, `al:rm:${String(a._id)}`);
    }

    await ctx.reply(lines.join("\n"), { reply_markup: kb });
  });

  bot.command("alert_add", async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const parts = (ctx.message?.text || "").split(" ").slice(1);
    const symbol = (parts[0] || "").trim();
    const dir = parseDirection(parts[1]);
    const target = parseTarget(parts[2]);

    if (!symbol || !dir || target === null) {
      await ctx.reply(["Usage: /alert_add <symbol> <above|below> <targetPrice>", "Example: /alert_add BTC above 70000"].join("\n"));
      return;
    }

    const coin = await resolveCoin(cfg.COINGECKO_API_BASE_URL, symbol, { cacheTtlMs: cfg.RESOLVE_CACHE_TTL_MS });
    if (!coin.ok) {
      await ctx.reply("I couldn't resolve that symbol right now. Please try again.");
      return;
    }

    const r = await createAlert({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, coin, direction: dir, target });
    const kb = new InlineKeyboard()
      .text("Cancel", "nav:cancel")
      .row()
      .text("View my alerts", "nav:alerts");

    await ctx.reply(
      `Alert created.\n${coin.name} (${coin.symbol}) ${dir} ${fmtUsd(target)}\nAlert id: ${r.alertId}`,
      { reply_markup: kb }
    );
  });

  bot.command("alert_remove", async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const alertId = (ctx.message?.text || "").split(" ").slice(1).join(" ").trim();
    if (!alertId) {
      await ctx.reply(["Usage: /alert_remove <alertId>", "Tip: use /alerts to copy the id."].join("\n"));
      return;
    }

    const r = await removeAlertById({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, alertId });
    if (!r.ok && r.reason === "bad_id") {
      await ctx.reply("That alert id doesn't look valid.");
      return;
    }

    await ctx.reply(r.modified ? "Alert removed." : "I couldn't find an active alert with that id.");
  });

  bot.command("alert_remove_coin", async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const symbol = (ctx.message?.text || "").split(" ").slice(1).join(" ").trim();
    if (!symbol) {
      await ctx.reply(["Usage: /alert_remove_coin <symbol>", "Example: /alert_remove_coin BTC"].join("\n"));
      return;
    }

    const coin = await resolveCoin(cfg.COINGECKO_API_BASE_URL, symbol, { cacheTtlMs: cfg.RESOLVE_CACHE_TTL_MS });
    if (!coin.ok) {
      await ctx.reply("I couldn't resolve that symbol right now. Please try again.");
      return;
    }

    const r = await removeAlertsByCoin({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, coinId: coin.coinId });
    await ctx.reply(`Removed ${r.modified} alert(s) for ${coin.name} (${coin.symbol}).`);
  });

  bot.callbackQuery(/^al:rm:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const userId = ctx.from?.id;
    const alertId = String(ctx.match?.[1] || "");
    if (!userId || !alertId) return;

    const r = await removeAlertById({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, alertId });
    if (!r.ok && r.reason === "bad_id") {
      await ctx.reply("That alert id doesn't look valid.");
      return;
    }

    await ctx.reply(r.modified ? "Alert removed." : "I couldn't find an active alert with that id.");
  });

  bot.callbackQuery(/^al:view:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const userId = ctx.from?.id;
    const coinId = String(ctx.match?.[1] || "");
    if (!userId || !coinId) return;

    const rows = await listAlerts({ mongoUri: cfg.MONGODB_URI, telegramUserId: userId, coinId });
    if (!rows.length) {
      await ctx.reply("No alerts for this coin.");
      return;
    }

    const lines = ["Alerts for this coin:"];
    const kb = new InlineKeyboard();
    for (const a of rows.slice(0, 20)) {
      const status = a.isActive ? "active" : "inactive";
      lines.push(`${String(a._id)} | ${a.direction} ${fmtUsd(a.target)} | ${status}`);
      if (a.isActive) kb.row().text("Remove", `al:rm:${String(a._id)}`);
    }

    await ctx.reply(lines.join("\n"), { reply_markup: kb });
  });

  bot.callbackQuery(/^al:add:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const userId = ctx.from?.id;
    const chatId = ctx.chat?.id;
    const coinId = String(ctx.match?.[1] || "");
    if (!userId || !chatId || !coinId) return;

    const coin = await resolveCoin(cfg.COINGECKO_API_BASE_URL, coinId, { cacheTtlMs: cfg.RESOLVE_CACHE_TTL_MS });
    if (!coin.ok) {
      await ctx.reply("I couldn't resolve that coin right now. Please try again.");
      return;
    }

    startAlertFlow({ chatId, userId, coinId: coin.coinId, symbol: coin.symbol, name: coin.name });

    const kb = new InlineKeyboard()
      .text("ABOVE", "al:dir:above")
      .text("BELOW", "al:dir:below")
      .row()
      .text("Cancel", "al:cancel");

    await ctx.reply(`Create alert for ${coin.name} (${coin.symbol}).\nChoose direction:`, { reply_markup: kb });
  });

  bot.callbackQuery(/^al:dir:(above|below)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const userId = ctx.from?.id;
    const chatId = ctx.chat?.id;
    if (!userId || !chatId) return;

    const dir = String(ctx.match?.[1] || "");
    const s = setDirection({ chatId, userId, direction: dir });
    if (!s) {
      await ctx.reply("Alert flow expired. Tap Add alert again.");
      return;
    }

    const kb = new InlineKeyboard().text("Cancel", "al:cancel");
    await ctx.reply(`Now send the target price in USD for ${s.name} (${s.symbol}) (${dir}).\nExample: 70000`, { reply_markup: kb });
  });

  bot.callbackQuery("al:cancel", async (ctx) => {
    await ctx.answerCallbackQuery();
    const userId = ctx.from?.id;
    const chatId = ctx.chat?.id;
    if (!userId || !chatId) return;
    clearFlow({ chatId, userId });
    await ctx.reply("Cancelled.");
  });

  // Capture target price entry for the inline flow
  bot.on("message:text", async (ctx, next) => {
    const raw = ctx.message?.text || "";
    if (raw.startsWith("/")) return next();

    const userId = ctx.from?.id;
    const chatId = ctx.chat?.id;
    if (!userId || !chatId) return next();

    const s = getState({ chatId, userId });
    if (!s || s.step !== "target") return next();

    const target = parseTarget(raw);
    if (target === null) {
      await ctx.reply("That doesn't look like a valid number. Send a target price like 70000, or tap Cancel.");
      return;
    }

    const coin = { coinId: s.coinId, symbol: s.symbol, name: s.name };
    const kb = new InlineKeyboard()
      .text("Confirm", "al:confirm")
      .text("Cancel", "al:cancel");

    // store target for confirm
    s.target = target;
    s.step = "confirm";

    await ctx.reply(
      `Confirm alert:\n${coin.name} (${coin.symbol}) ${s.direction} ${fmtUsd(target)}`,
      { reply_markup: kb }
    );
  });

  bot.callbackQuery("al:confirm", async (ctx) => {
    await ctx.answerCallbackQuery();
    const userId = ctx.from?.id;
    const chatId = ctx.chat?.id;
    if (!userId || !chatId) return;

    const s = getState({ chatId, userId });
    if (!s || s.step !== "confirm" || !s.direction || !s.target) {
      await ctx.reply("Alert flow expired. Tap Add alert again.");
      return;
    }

    const coin = { coinId: s.coinId, symbol: s.symbol, name: s.name };
    const r = await createAlert({
      mongoUri: cfg.MONGODB_URI,
      telegramUserId: userId,
      coin,
      direction: s.direction,
      target: s.target
    });

    clearFlow({ chatId, userId });

    const kb = new InlineKeyboard()
      .text("View my alerts", "nav:alerts")
      .row()
      .text("View coin price", `price:refresh:${coin.coinId}`);

    await ctx.reply(
      `Alert created.\n${coin.name} (${coin.symbol}) ${s.direction} ${fmtUsd(s.target)}\nAlert id: ${r.alertId}`,
      { reply_markup: kb }
    );
  });
}
