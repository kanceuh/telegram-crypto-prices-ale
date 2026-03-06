const pending = new Map();

function key(chatId, userId) {
  return String(chatId) + ":" + String(userId);
}

export function startAlertFlow({ chatId, userId, coinId, symbol, name }) {
  pending.set(key(chatId, userId), {
    step: "direction",
    coinId: String(coinId),
    symbol: String(symbol),
    name: String(name),
    startedAt: Date.now()
  });

  if (pending.size > 5000) {
    const first = pending.keys().next().value;
    if (first) pending.delete(first);
  }
}

export function setDirection({ chatId, userId, direction }) {
  const s = pending.get(key(chatId, userId));
  if (!s) return null;
  s.direction = direction;
  s.step = "target";
  return s;
}

export function getState({ chatId, userId }) {
  const s = pending.get(key(chatId, userId));
  if (!s) return null;

  // expire after 10 minutes
  if (Date.now() - s.startedAt > 10 * 60_000) {
    pending.delete(key(chatId, userId));
    return null;
  }

  return s;
}

export function clearFlow({ chatId, userId }) {
  pending.delete(key(chatId, userId));
}
