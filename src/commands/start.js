import { InlineKeyboard } from "grammy";
import { upsertUser } from "../services/users.js";
import { cfg } from "../lib/config.js";
import { safeErr } from "../lib/safeErr.js";

export default function register(bot) {
  bot.command("start", async (ctx) => {
    try {
      if (ctx.from?.id) await upsertUser({ mongoUri: cfg.MONGODB_URI, telegramUserId: ctx.from.id });
    } catch (e) {
      console.warn("[start] user upsert failed", { err: safeErr(e) });
    }

    const kb = new InlineKeyboard()
      .text("Price lookup", "nav:price")
      .row()
      .text("My watchlist", "nav:watchlist")
      .row()
      .text("My alerts", "nav:alerts")
      .row()
      .text("Help", "nav:help");

    await ctx.reply(
      [
        "Welcome.",
        "I can look up crypto prices, manage your watchlist, and notify you when a price crosses your alert target.",
        "",
        "Try: /price BTC"
      ].join("\n"),
      { reply_markup: kb }
    );
  });
}
