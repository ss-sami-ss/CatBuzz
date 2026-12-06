import { sql } from "drizzle-orm";
import type { Db } from "../db/client";

export const groupRealtimeChannel = "catbuzz_group_changed";
export const conversationRealtimeChannel = "catbuzz_conversation_changed";

export async function notifyGroupChanged(tx: Pick<Db, "execute">, groupId: string) {
  await tx.execute(sql`select pg_notify(${groupRealtimeChannel}, ${groupId})`);
}

export async function notifyConversationChanged(tx: Pick<Db, "execute">, id: string) {
  await tx.execute(sql`select pg_notify(${conversationRealtimeChannel}, ${id})`);
}
