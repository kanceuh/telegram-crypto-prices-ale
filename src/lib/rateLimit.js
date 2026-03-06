const lastByKey = new Map();

export function shouldThrottle(key, windowMs) {
  const now = Date.now();
  const last = lastByKey.get(key) || 0;
  if (now - last < windowMs) return true;
  lastByKey.set(key, now);

  if (lastByKey.size > 5000) {
    const firstKey = lastByKey.keys().next().value;
    if (firstKey !== undefined) lastByKey.delete(firstKey);
  }

  return false;
}
