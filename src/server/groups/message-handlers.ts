import { and, asc, desc, eq, sql } from "drizzle-orm";
import { IsoDateTime, Uuid } from "@/shared/contracts/common";
import { GroupMessageQuery, SendGroupMessage } from "@/shared/contracts/group-messages";
import { requireGroupRole } from "../auth/access-policy";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { conversations, groups, messages, users } from "../db/schema";
import { serverEnv } from "../env";
import { ApiError } from "../http/api-error";
import { decodeCursor, encodeCursor } from "../http/cursor";
import { ok, parseJson, parseQuery, withApi } from "../http/respond";

import { notifyGroupChanged } from "./realtime-signal";

type Params = { id: string };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const fields = {
  id: messages.id,
  authorId: messages.authorId,
  body: messages.body,
  createdAt: sql<string>`to_char(${messages.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
};

export function createGroupMessageHandlers(
  db: () => Db,
  session: (request: Request) => Promise<SessionUser>,
  secret: () => string,
) {
  async function context(request: Request, { id }: Params) {
    const actor = await session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    const group = Uuid.safeParse(id);
    if (!group.success) throw new ApiError("NOT_FOUND");
    return { actorId: actor.userId, groupId: group.data.toLowerCase() };
  }

  async function conversation(tx: Tx, actorId: string, groupId: string, write: boolean) {
    // Membership changes take the same group lock. Authorization and data access share one transaction.
    const [group] = await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId))
      .for(write ? "update" : "share");
    if (!group) throw new ApiError("NOT_FOUND");
    await requireGroupRole(tx, actorId, groupId, ["member", "moderator", "admin"]);
    const [row] = await tx.select({ id: conversations.id }).from(conversations)
      .where(and(eq(conversations.groupId, groupId), eq(conversations.kind, "group")))
      .orderBy(asc(conversations.createdAt), asc(conversations.id)).limit(1);
    return row?.id;
  }

  return {
    list: withApi<Params>(async (request, ctx) => {
      const { actorId, groupId } = await context(request, ctx.params);
      const { cursor, limit } = parseQuery(request, GroupMessageQuery);
      const cursorSecret = secret() + ":group-messages:" + groupId;
      const marker = cursor ? decodeCursor(cursor, cursorSecret) : undefined;
      if (marker && (!Uuid.safeParse(marker.id).success || !IsoDateTime.safeParse(marker.sortKey).success)) {
        throw new ApiError("INVALID_CURSOR");
      }
      return db().transaction(async (tx) => {
        const conversationId = await conversation(tx, actorId, groupId, false);
        if (!conversationId) return ok(ctx, [], { nextCursor: null });
        const rows = await tx.select({ ...fields, username: users.username }).from(messages)
          .innerJoin(users, eq(messages.authorId, users.id)).where(and(
            eq(messages.conversationId, conversationId), eq(messages.moderation, "visible"),
            marker ? sql`(${messages.createdAt}, ${messages.id}) > (${marker.sortKey}::timestamptz, ${marker.id}::uuid)` : undefined,
          )).orderBy(
            marker ? asc(messages.createdAt) : desc(messages.createdAt),
            marker ? asc(messages.id) : desc(messages.id),
          ).limit(limit);
        if (!marker) rows.reverse();
        const last = rows.at(-1);
        return ok(ctx, rows, { nextCursor: last ? encodeCursor({ id: last.id, sortKey: last.createdAt }, cursorSecret) : cursor ?? null });
      });
    }),
    send: withApi<Params>(async (request, ctx) => {
      const { actorId, groupId } = await context(request, ctx.params);
      const { clientMessageId, body } = await parseJson(request, SendGroupMessage);
      return db().transaction(async (tx) => {
        let conversationId = await conversation(tx, actorId, groupId, true);
        if (!conversationId) {
          const [created] = await tx.insert(conversations).values({ kind: "group", groupId }).returning({ id: conversations.id });
          conversationId = created!.id;
        }
        const [user] = await tx.select({ username: users.username }).from(users).where(eq(users.id, actorId));
        const key = clientMessageId.toLowerCase();
        const [existing] = await tx.select({ ...fields, moderation: messages.moderation }).from(messages)
          .where(and(eq(messages.conversationId, conversationId), eq(messages.clientMessageId, key)));
        if (existing) {
          const { moderation, ...message } = existing;
          if (message.authorId !== actorId || message.body !== body || moderation !== "visible") throw new ApiError("CONFLICT");
          return ok(ctx, { ...message, username: user!.username });
        }
        // Generate a strictly increasing timestamp after taking the lock, even after clock adjustments.
        const [message] = await tx.insert(messages).values({
          conversationId, authorId: actorId, clientMessageId: key, body,
          createdAt: sql`greatest(clock_timestamp(),
            (select max(m.created_at) + interval '1 microsecond' from messages m where m.conversation_id = ${conversationId}::uuid))`,
        }).returning(fields);
        await notifyGroupChanged(tx, groupId);
        return ok(ctx, { ...message!, username: user!.username }, { status: 201 });
      });
    }),
  };
}

export const groupMessageHandlers = createGroupMessageHandlers(
  getDb, (request) => authHandlers().requireSession(request), () => serverEnv().CURSOR_SECRET,
);
