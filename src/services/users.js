import { getDb } from "../lib/db.js";
import { safeErr } from "../lib/safeErr.js";

export async function upsertUser({ mongoUri, telegramUserId }) {
  const db = await getDb(mongoUri);
  if (!db) throw new Error("MONGODB_URI missing");

  try {
    await db.collection("users").updateOne(
      { telegramUserId: String(telegramUserId) },
      {
        $setOnInsert: { createdAt: new Date() },
        $set: { telegramUserId: String(telegramUserId), updatedAt: new Date() }
      },
      { upsert: true }
    );
  } catch (e) {
    console.error("[db] users upsert failed", { op: "updateOne", err: safeErr(e) });
    throw e;
  }
}
