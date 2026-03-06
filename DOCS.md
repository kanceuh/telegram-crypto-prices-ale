What this bot does
This Telegram bot provides crypto price lookup, personal watchlists, and price alerts. Alerts are checked in the background on a polling interval and you get a notification when your target is hit.

Setup
1) Create a Telegram bot with BotFather and get the token.
2) Create a MongoDB database (Atlas is fine) and get MONGODB_URI.
3) Copy .env.sample to .env and fill in values.
4) Install and run:
   npm run build
   npm run dev

Environment variables
1) TELEGRAM_BOT_TOKEN (required)
Telegram bot token.

2) MONGODB_URI (required)
Mongo connection string used to store users, watchlists, and alerts.

3) COINGECKO_API_BASE_URL (optional)
Base URL for CoinGecko API. Default is https://api.coingecko.com/api/v3

Operational notes
1) Polling interval
The alert poller runs every 45 seconds by default (POLL_INTERVAL_MS).

2) Caching
Prices are cached in memory for ~30 seconds (PRICE_CACHE_TTL_MS). Symbol resolution is cached longer (RESOLVE_CACHE_TTL_MS).

3) API limits
CoinGecko can rate-limit. The bot uses short-lived caching and batches alert checks by coin id.

4) API down behavior
If CoinGecko fails, /price and /watchlist will use cached data when available and label it as stale. The poller will log failures and temporarily back off.

Commands
1) /start
Shows a welcome message and shortcut buttons.

2) /help
Shows how to use commands and examples.

3) /price <symbol>
Looks up the current USD price and 24h change.
Example: /price BTC

4) /watchlist
Lists your watchlist and shows prices (cached when needed).

5) /watchlist_add <symbol>
Adds a coin to your watchlist.
Example: /watchlist_add ETH

6) /watchlist_remove <symbol>
Removes a coin from your watchlist.
Example: /watchlist_remove ETH

7) /alerts
Lists your alerts.

8) /alert_add <symbol> <above|below> <targetPrice>
Creates an alert.
Examples: /alert_add BTC above 70000
          /alert_add ETH below 2500

9) /alert_remove <alertId>
Removes (deactivates) a single alert.

10) /alert_remove_coin <symbol>
Removes (deactivates) all alerts for a coin.
Example: /alert_remove_coin BTC

Database collections
1) users
Fields: telegramUserId, createdAt, updatedAt

2) watchlists
Fields: telegramUserId, coinId, symbol, name, createdAt, updatedAt
Unique index: (telegramUserId, coinId)

3) alerts
Fields: telegramUserId, coinId, symbol, name, direction, target, isActive, createdAt, updatedAt, lastTriggeredAt, lastTriggeredPrice

Troubleshooting
1) Bot does not start
Check TELEGRAM_BOT_TOKEN is set.

2) Commands work but watchlist/alerts fail
Check MONGODB_URI is set and reachable.

3) Price lookups failing
CoinGecko may be rate-limiting or down. Try again later; cached values may still be shown when available.
