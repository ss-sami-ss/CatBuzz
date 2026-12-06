import { and, eq } from "drizzle-orm";
import { Uuid } from "@/shared/contracts/common";
import type { Db } from "../db/client";
import { conversations, messages } from "../db/schema";
import type { MediaStorage } from "./storage";

const prefix = "private/conversations/";
const graceMs = 24 * 60 * 60_000;

export async function cleanOrphanPrivateImages(db: Db, storage: Pick<MediaStorage, "list" | "remove">, now: Date) {
  const cutoff = now.getTime() - graceMs;
  for await (const { key, modifiedAt } of storage.list(prefix)) {
    if (!key.startsWith(prefix) || !(modifiedAt.getTime() < cutoff)) continue;
    const [id = "", filename = "", ...nested] = key.slice(prefix.length).split("/");
    const match = /^([0-9a-f-]+)-[0-9a-f]{64}\.jpg$/.exec(filename);
    if (nested.length || !Uuid.safeParse(id).success || !Uuid.safeParse(match?.[1]).success) continue;

    await db.transaction(async (tx) => {
      // Send holds the same row lock through the object write and the message commit.
      await tx.select({ id: conversations.id }).from(conversations).where(eq(conversations.id, id)).for("update");
      const [message] = await tx.select({ id: messages.id }).from(messages)
        .where(and(eq(messages.conversationId, id), eq(messages.privateImageKey, key))).limit(1);
      if (!message) await storage.remove(key);
    });
  }
}
