export const cfg = {
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  MONGODB_URI: process.env.MONGODB_URI || "",

  COINGECKO_API_BASE_URL:
    process.env.COINGECKO_API_BASE_URL || "https://api.coingecko.com/api/v3",

  PRICE_CACHE_TTL_MS: Number(process.env.PRICE_CACHE_TTL_MS || 30_000),
  RESOLVE_CACHE_TTL_MS: Number(process.env.RESOLVE_CACHE_TTL_MS || 12 * 60 * 60_000),

  USER_THROTTLE_MS: Number(process.env.USER_THROTTLE_MS || 2500),

  POLL_INTERVAL_MS: Number(process.env.POLL_INTERVAL_MS || 45_000),
  ALERT_COOLDOWN_MS: Number(process.env.ALERT_COOLDOWN_MS || 10 * 60_000),
  ALERT_HYSTERESIS_PCT: Number(process.env.ALERT_HYSTERESIS_PCT || 0.001),

  MAX_WATCHLIST_ITEMS: Number(process.env.MAX_WATCHLIST_ITEMS || 50),
  MAX_ACTIVE_ALERTS: Number(process.env.MAX_ACTIVE_ALERTS || 50)
};
