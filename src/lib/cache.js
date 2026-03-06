export class TtlCache {
  constructor({ ttlMs = 60_000, max = 5000 } = {}) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.map = new Map();
  }

  get(key) {
    const v = this.map.get(key);
    if (!v) return null;
    if (v.expiresAt <= Date.now()) {
      this.map.delete(key);
      return null;
    }
    return v.value;
  }

  set(key, value, ttlMs) {
    const expiresAt = Date.now() + Number(ttlMs || this.ttlMs);
    this.map.set(key, { value, expiresAt });

    if (this.map.size > this.max) {
      const firstKey = this.map.keys().next().value;
      if (firstKey !== undefined) this.map.delete(firstKey);
    }
  }

  delete(key) {
    this.map.delete(key);
  }

  clear() {
    this.map.clear();
  }
}
