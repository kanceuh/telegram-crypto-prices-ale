import { buildBotProfile } from "../lib/botProfile.js";

export default function register(bot) {
  bot.command("help", async (ctx) => {
    const text = [
      buildBotProfile(),
      "",
      "Price:",
      "/price <symbol>",
      "Example: /price BTC",
      "",
      "Watchlist:",
      "/watchlist",
      "/watchlist_add <symbol>",
      "/watchlist_remove <symbol>",
      "Examples: /watchlist_add ETH   /watchlist_remove ETH",
      "",
      "Alerts:",
      "/alerts",
      "/alert_add <symbol> <above|below> <targetPrice>",
      "/alert_remove <alertId>",
      "/alert_remove_coin <symbol>",
      "Examples: /alert_add BTC above 70000   /alert_add ETH below 2500",
      "",
      "Notes:",
      "Symbols are resolved via the price service (CoinGecko). If your input is ambiguous, I may ask you to pick the right coin.",
      "Common symbols: BTC, ETH, SOL, DOGE."
    ].join("\n");

    await ctx.reply(text);
  });
}
