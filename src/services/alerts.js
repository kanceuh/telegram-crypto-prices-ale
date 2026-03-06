import { ObjectId } from "mongodb";
import { getDb } from "../lib/db.js";
import { safeErr } from "../lib/safeErr.js";

export async function createAlert({ mongoUri, telegramUserId, coin, direction, target }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  const doc = {
    telegramUserId: String(telegramUserId),
    coinId: String(coin.coinId),
    symbol: String(coin.symbol),
    name: String(coin.name),
    direction: String(direction),
    target: Number(target),
    isActive: true,
    lastTriggeredAt: null,
    lastTriggeredPrice: null
  };

  try {
    const r = await db.collection("alerts").insertOne({
      ...doc,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    return { ok: true, alertId: String(r.insertedId) };
  } catch (e) {
    console.error("[db] alerts create failed", { op: "insertOne", err: safeErr(e) });
    throw e;
  }
}

export async function listAlerts({ mongoUri, telegramUserId, coinId }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  const q = { telegramUserId: String(telegramUserId) };
  if (coinId) q.coinId = String(coinId);

  try {
    return await db
      .collection("alerts")
      .find(q)
      .sort({ isActive: -1, updatedAt: -1 })
      .limit(500)
      .toArray();
  } catch (e) {
    console.error("[db] alerts list failed", { op: "find", err: safeErr(e) });
    throw e;
  }
}

export async function removeAlertById({ mongoUri, telegramUserId, alertId }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  let _id;
  try {
    _id = new ObjectId(String(alertId));
  } catch {
    return { ok: false, reason: "bad_id" };
  }

  try {
    const r = await db.collection("alerts").updateOne(
      { _id, telegramUserId: String(telegramUserId) },
      { $set: { isActive: false, updatedAt: new Date() } }
    );
    return { ok: true, modified: r.modifiedCount || 0 };
  } catch (e) {
    console.error("[db] alerts remove failed", { op: "updateOne", err: safeErr(e) });
    throw e;
  }
}

export async function removeAlertsByCoin({ mongoUri, telegramUserId, coinId }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  try {
    const r = await db.collection("alerts").updateMany(
      { telegramUserId: String(telegramUserId), coinId: String(coinId) },
      { $set: { isActive: false, updatedAt: new Date() } }
    );
    return { ok: true, modified: r.modifiedCount || 0 };
  } catch (e) {
    console.error("[db] alerts remove coin failed", { op: "updateMany", err: safeErr(e) });
    throw e;
  }
}

export async function listActiveAlerts({ mongoUri }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  try {
    return await db
      .collection("alerts")
      .find({ isActive: true })
      .project({
        telegramUserId: 1,
        coinId: 1,
        symbol: 1,
        name: 1,
        direction: 1,
        target: 1,
        isActive: 1,
        createdAt: 1,
        updatedAt: 1,
        lastTriggeredAt: 1,
        lastTriggeredPrice: 1
      })
      .limit(5000)
      .toArray();
  } catch (e) {
    console.error("[db] alerts active list failed", { op: "find", err: safeErr(e) });
    throw e;
  }
}

export async function markTriggered({ mongoUri, alertId, price }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  let _id;
  try {
    _id = new ObjectId(String(alertId));
  } catch {
    return { ok: false, reason: "bad_id" };
  }

  try {
    const r = await db.collection("alerts").updateOne(
      { _id },
      {
        $set: {
          isActive: false,
          lastTriggeredAt: new Date(),
          lastTriggeredPrice: Number(price),
          updatedAt: new Date()
        }
      }
    );
    return { ok: true, modified: r.modifiedCount || 0 };
  } catch (e) {
    console.error("[db] alerts markTriggered failed", { op: "updateOne", err: safeErr(e) });
    throw e;
  }
}
