export function buildBotProfile() {
  return [
    "Purpose: crypto price lookup, watchlists, and price alerts with background notifications.",
    "Public commands: /start, /help, /price, /watchlist, /watchlist_add, /watchlist_remove, /alerts, /alert_add, /alert_remove, /alert_remove_coin.",
    "Key rules: per-user rate limiting on price/refresh, short-lived in-memory caching, and API-down fallback to cached values when possible.",
    "Notes: symbols are resolved via CoinGecko search and may require disambiguation.",
    "Group rule: this bot is intended for DMs; in groups it only responds when used via commands/buttons."
  ].join("\n");
}
