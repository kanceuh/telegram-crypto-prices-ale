import { getDb } from "../lib/db.js";
import { safeErr } from "../lib/safeErr.js";

export async function addToWatchlist({ mongoUri, telegramUserId, coin }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  const doc = {
    telegramUserId: String(telegramUserId),
    coinId: String(coin.coinId),
    symbol: String(coin.symbol),
    name: String(coin.name)
  };

  try {
    await db.collection("watchlists").updateOne(
      { telegramUserId: doc.telegramUserId, coinId: doc.coinId },
      {
        $setOnInsert: { createdAt: new Date() },
        $set: { ...doc, updatedAt: new Date() }
      },
      { upsert: true }
    );
    return { ok: true };
  } catch (e) {
    console.error("[db] watchlists add failed", { op: "updateOne", err: safeErr(e) });
    throw e;
  }
}

export async function removeFromWatchlist({ mongoUri, telegramUserId, coinId }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  try {
    const r = await db
      .collection("watchlists")
      .deleteOne({ telegramUserId: String(telegramUserId), coinId: String(coinId) });
    return { ok: true, deleted: r.deletedCount || 0 };
  } catch (e) {
    console.error("[db] watchlists remove failed", { op: "deleteOne", err: safeErr(e) });
    throw e;
  }
}

export async function listWatchlist({ mongoUri, telegramUserId }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  try {
    return await db
      .collection("watchlists")
      .find({ telegramUserId: String(telegramUserId) })
      .sort({ updatedAt: -1, })
      .limit(200)
      .toArray();
  } catch (e) {
    console.error("[db] watchlists list failed", { op: "find", err: safeErr(e) });
    throw e;
  }
}

export async function isInWatchlist({ mongoUri, telegramUserId, coinId }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  try {
    const r = await db
      .collection("watchlists")
      .findOne({ telegramUserId: String(telegramUserId), coinId: String(coinId) }, { projection: { _id: 1 } });
    return !!r;
  } catch (e) {
    console.error("[db] watchlists isIn failed", { op: "findOne", err: safeErr(e) });
    throw e;
  }
}
