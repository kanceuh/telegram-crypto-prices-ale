import { MongoClient } from "mongodb";
import { safeErr } from "./safeErr.js";

let _client = null;
let _db = null;
let _indexesEnsured = false;

export async function getDb(mongoUri) {
  if (!mongoUri) return null;
  if (_db) return _db;

  _client = new MongoClient(mongoUri, {
    maxPoolSize: 5,
    ignoreUndefined: true
  });

  try {
    await _client.connect();
    _db = _client.db();
    return _db;
  } catch (e) {
    console.error("[db] connect failed", { err: safeErr(e) });
    throw e;
  }
}

export async function ensureIndexes(mongoUri) {
  if (_indexesEnsured) return;
  const db = await getDb(mongoUri);
  if (!db) return;

  try {
    await db.collection("users").createIndex({ telegramUserId: 1 }, { unique: true });

    await db
      .collection("watchlists")
      .createIndex({ telegramUserId: 1, coinId: 1 }, { unique: true });
    await db.collection("watchlists").createIndex({ telegramUserId: 1, updatedAt: -1 });

    await db.collection("alerts").createIndex({ telegramUserId: 1, isActive: 1, updatedAt: -1 });
    await db.collection("alerts").createIndex({ isActive: 1, coinId: 1, updatedAt: -1 });

    _indexesEnsured = true;
    console.log("[db] indexes ensured");
  } catch (e) {
    console.error("[db] ensureIndexes failed", { err: safeErr(e) });
  }
}
