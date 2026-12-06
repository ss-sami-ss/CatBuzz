import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { IsoDateTime, Uuid } from "@/shared/contracts/common";
import { GroupMessageQuery, SendGroupMessage } from "@/shared/contracts/group-messages";
import { MAX_IMAGE_BYTES } from "@/shared/contracts/uploads";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, conversationParticipants, conversations, messages, moderationReports, users } from "../db/schema";
import { serverEnv } from "../env";
import { ApiError } from "../http/api-error";
import { decodeCursor, encodeCursor } from "../http/cursor";
import { ok, parseJson, parseQuery, withApi } from "../http/respond";
import { sanitizeImage } from "../media/image";
import { getMediaStorage, type MediaStorage } from "../media/storage";
import { readUpload } from "../media/upload-handlers";
import { enforceRate } from "../rate-limit";
import { getRedis } from "../redis";
import { notifyConversationChanged } from "./realtime-signal";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Params = { id: string };
const startInput = z.strictObject({ recipientId: Uuid });
const blockInput = z.strictObject({ blocked: z.boolean() });
const imageInput = z.strictObject({ clientMessageId: Uuid, size: z.coerce.number().int().positive().max(MAX_IMAGE_BYTES) });
const reportInput = z.strictObject({
  messageId: Uuid, category: z.enum(["abuse", "privacy", "spam", "other"]),
  description: z.string().trim().min(5).max(1000),
});
const fields = {
  id: messages.id, authorId: messages.authorId, body: messages.body,
  hasImage: sql<boolean>`${messages.privateImageKey} is not null`,
  createdAt: sql<string>`to_char(${messages.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
};
const peer = alias(conversationParticipants, "peer");

export function createPrivateMessageHandlers(db: () => Db, session: (request: Request) => Promise<SessionUser>, secret: () => string,
  storage: () => Pick<MediaStorage, "read" | "write"> = getMediaStorage,
  limitImages = (userId: string) => enforceRate(getRedis(serverEnv().REDIS_URL),
    { name: "private-message-image", limit: 30, windowSec: 600 }, userId)) {
  async function actor(request: Request) {
    const user = await session(request);
    if (user.status !== "active") throw new ApiError("FORBIDDEN");
    return user.userId.toLowerCase();
  }

  async function authorize(tx: Tx, id: string, userId: string, write: boolean, allowBlocked = false) {
    const [row] = await tx.select({ id: conversations.id }).from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.kind, "private"), sql`exists (
        select 1 from conversation_participants member where member.conversation_id = ${conversations.id}
          and member.user_id = ${userId}::uuid and member.left_at is null
      )`)).for(write ? "update" : "share");
    if (!row) throw new ApiError("NOT_FOUND");
    const parties = await tx.select({ id: users.id, username: users.username, status: users.status,
      leftAt: conversationParticipants.leftAt, blockedAt: conversationParticipants.blockedAt })
      .from(conversationParticipants).innerJoin(users, eq(users.id, conversationParticipants.userId))
      .where(eq(conversationParticipants.conversationId, id)).orderBy(users.id).for("share", { of: [conversationParticipants, users] });
    const member = parties.find((party) => party.id === userId);
    if (!member || parties.length !== 2 || parties.some((party) => party.leftAt || party.status !== "active")) throw new ApiError("NOT_FOUND");
    if (!allowBlocked && parties.some((party) => party.blockedAt)) throw new ApiError("NOT_FOUND");
    return member;
  }

  function conversationId(params: Params) {
    const id = Uuid.safeParse(params.id);
    if (!id.success) throw new ApiError("NOT_FOUND");
    return id.data.toLowerCase();
  }

  async function save(id: string, userId: string, clientMessageId: string, body: string, image?: Buffer) {
    const key = clientMessageId.toLowerCase();
    const imageKey = image ? `private/conversations/${id}/${key}-${createHash("sha256").update(image).digest("hex")}.jpg` : null;
    return db().transaction(async (tx) => {
      const { username } = await authorize(tx, id, userId, true);
      const [previous] = await tx.select({ ...fields, moderation: messages.moderation, privateImageKey: messages.privateImageKey })
        .from(messages).where(and(eq(messages.conversationId, id), eq(messages.clientMessageId, key)));
      if (previous) {
        const { moderation, privateImageKey, ...message } = previous;
        if (message.authorId !== userId || message.body !== body || moderation !== "visible" || privateImageKey !== imageKey) {
          throw new ApiError("CONFLICT");
        }
        return { message: { ...message, username }, status: 200 as const };
      }
      if (image && imageKey) await storage().write(imageKey, image, "image/jpeg");
      const [message] = await tx.insert(messages).values({
        conversationId: id, authorId: userId, clientMessageId: key, body, privateImageKey: imageKey,
        createdAt: sql`greatest(clock_timestamp(), (select max(m.created_at) + interval '1 microsecond' from messages m where m.conversation_id = ${id}::uuid))`,
      }).returning(fields);
      await notifyConversationChanged(tx, id);
      return { message: { ...message!, username }, status: 201 as const };
    });
  }

  return {
    inbox: withApi(async (request, ctx) => {
      const userId = await actor(request);
      const rows = await db().select({
        id: conversations.id, username: users.username, blocked: sql<boolean>`${conversationParticipants.blockedAt} is not null`,
      }).from(conversationParticipants)
        .innerJoin(conversations, eq(conversations.id, conversationParticipants.conversationId))
        .innerJoin(peer, and(eq(peer.conversationId, conversations.id), ne(peer.userId, userId)))
        .innerJoin(users, eq(users.id, peer.userId))
        .where(and(eq(conversationParticipants.userId, userId), eq(conversations.kind, "private"), eq(users.status, "active"),
          sql`${conversationParticipants.leftAt} is null and ${peer.leftAt} is null
            and (select count(*) from conversation_participants cp where cp.conversation_id = ${conversations.id}) = 2`))
        .orderBy(desc(conversations.createdAt), desc(conversations.id));
      return ok(ctx, rows);
    }),
    async authorizeRealtime(request: Request, id: string) {
      const userId = await actor(request);
      await db().transaction((tx) => authorize(tx, conversationId({ id }), userId, false));
    },
    start: withApi(async (request, ctx) => {
      const userId = await actor(request);
      const recipientId = (await parseJson(request, startInput)).recipientId.toLowerCase();
      if (userId === recipientId) throw new ApiError("VALIDATION_FAILED");
      const result = await db().transaction(async (tx) => {
        const ids = [userId, recipientId];
        // Both directions take the same ordered account locks before searching or inserting.
        const accounts = await tx.select({ status: users.status }).from(users).where(inArray(users.id, ids)).orderBy(users.id).for("no key update");
        if (accounts.length !== 2 || accounts.some(({ status }) => status !== "active")) throw new ApiError("NOT_FOUND");
        const [existing] = await tx.select({ id: conversations.id,
          revoked: sql<boolean>`bool_or(${conversationParticipants.leftAt} is not null or ${conversationParticipants.blockedAt} is not null)` }).from(conversations)
          .innerJoin(conversationParticipants, eq(conversationParticipants.conversationId, conversations.id))
          .where(and(eq(conversations.kind, "private"), inArray(conversationParticipants.userId, ids)))
          .groupBy(conversations.id).having(sql`count(*) = 2 and (select count(*) from conversation_participants cp
            where cp.conversation_id = ${conversations.id}) = 2`)
          .orderBy(asc(conversations.createdAt), asc(conversations.id)).limit(1);
        if (existing) {
          if (existing.revoked) throw new ApiError("NOT_FOUND");
          return { id: existing.id, created: false };
        }
        const [saved] = await tx.insert(conversations).values({ kind: "private" }).returning({ id: conversations.id });
        await tx.insert(conversationParticipants).values(ids.map((userId) => ({ conversationId: saved!.id, userId })));
        return { id: saved!.id, created: true };
      });
      return ok(ctx, { id: result.id }, { status: result.created ? 201 : 200 });
    }),
    block: withApi<Params>(async (request, ctx) => {
      const userId = await actor(request);
      const id = conversationId(ctx.params);
      const { blocked } = await parseJson(request, blockInput);
      await db().transaction(async (tx) => {
        const member = await authorize(tx, id, userId, true, true);
        if (Boolean(member.blockedAt) === blocked) return;
        await tx.update(conversationParticipants).set({ blockedAt: blocked ? new Date() : null }).where(and(
          eq(conversationParticipants.conversationId, id), eq(conversationParticipants.userId, userId),
        ));
        await tx.insert(auditLogs).values({ actorId: userId, action: blocked ? "conversation.blocked" : "conversation.unblocked",
          resourceKind: "conversation", resourceId: id, requestId: ctx.requestId, changes: {} });
        await notifyConversationChanged(tx, id);
      });
      return ok(ctx, { blocked });
    }),
    report: withApi<Params>(async (request, ctx) => {
      const userId = await actor(request);
      const id = conversationId(ctx.params);
      const { messageId, category, description } = await parseJson(request, reportInput);
      const result = await db().transaction(async (tx) => {
        await authorize(tx, id, userId, true, true);
        const [message] = await tx.select({ id: messages.id }).from(messages).where(and(
          eq(messages.conversationId, id), eq(messages.id, messageId), ne(messages.authorId, userId),
          eq(messages.moderation, "visible"),
        ));
        if (!message) throw new ApiError("NOT_FOUND");
        const [previous] = await tx.select({ id: moderationReports.id }).from(moderationReports).where(and(
          eq(moderationReports.targetKind, "message"), eq(moderationReports.targetId, messageId),
          eq(moderationReports.reporterId, userId), inArray(moderationReports.status, ["open", "reviewing"]),
        )).limit(1);
        if (previous) return { id: previous.id, created: false };
        const [saved] = await tx.insert(moderationReports).values({
          reporterId: userId, targetKind: "message", targetId: messageId, category, description,
        }).returning({ id: moderationReports.id });
        return { id: saved!.id, created: true };
      });
      return ok(ctx, { id: result.id }, { status: result.created ? 201 : 200 });
    }),
    list: withApi<Params>(async (request, ctx) => {
      const userId = await actor(request);
      const id = conversationId(ctx.params);
      const { cursor, limit } = parseQuery(request, GroupMessageQuery);
      const scope = secret() + ":private-messages:" + id;
      const marker = cursor ? decodeCursor(cursor, scope) : undefined;
      if (marker && (!Uuid.safeParse(marker.id).success || !IsoDateTime.safeParse(marker.sortKey).success)) throw new ApiError("INVALID_CURSOR");
      return db().transaction(async (tx) => {
        await authorize(tx, id, userId, false);
        const rows = await tx.select({ ...fields, username: users.username }).from(messages)
          .innerJoin(users, eq(users.id, messages.authorId)).where(and(
            eq(messages.conversationId, id), eq(messages.moderation, "visible"),
            marker ? sql`(${messages.createdAt}, ${messages.id}) > (${marker.sortKey}::timestamptz, ${marker.id}::uuid)` : undefined,
          )).orderBy(marker ? asc(messages.createdAt) : desc(messages.createdAt), marker ? asc(messages.id) : desc(messages.id)).limit(limit);
        if (!marker) rows.reverse();
        const last = rows.at(-1);
        return ok(ctx, rows, { nextCursor: last ? encodeCursor({ id: last.id, sortKey: last.createdAt }, scope) : cursor ?? null });
      });
    }),
    send: withApi<Params>(async (request, ctx) => {
      const userId = await actor(request);
      const id = conversationId(ctx.params);
      const { body, clientMessageId } = await parseJson(request, SendGroupMessage);
      const { message, status } = await save(id, userId, clientMessageId, body);
      return ok(ctx, message, { status });
    }),
    sendImage: withApi<Params>(async (request, ctx) => {
      const userId = await actor(request);
      const id = conversationId(ctx.params);
      const { clientMessageId, size } = parseQuery(request, imageInput);
      const mime = request.headers.get("content-type");
      if (!mime || !["image/jpeg", "image/png", "image/webp"].includes(mime)) throw new ApiError("VALIDATION_FAILED");
      await db().transaction((tx) => authorize(tx, id, userId, false));
      await limitImages(userId);
      const image = await sanitizeImage(await readUpload(request, size), mime);
      const { message, status } = await save(id, userId, clientMessageId, "", image);
      return ok(ctx, message, { status });
    }),
    image: withApi<Params & { messageId: string }>(async (request, ctx) => {
      const userId = await actor(request);
      const id = conversationId(ctx.params);
      const messageId = conversationId({ id: ctx.params.messageId });
      return db().transaction(async (tx) => {
        await authorize(tx, id, userId, false);
        const [row] = await tx.select({ key: messages.privateImageKey }).from(messages)
          .where(and(eq(messages.conversationId, id), eq(messages.id, messageId), eq(messages.moderation, "visible"))).for("share");
        if (!row?.key) throw new ApiError("NOT_FOUND");
        const bytes = await storage().read(row.key, MAX_IMAGE_BYTES);
        if (!bytes) throw new ApiError("NOT_FOUND");
        return new Response(new Uint8Array(bytes), { headers: {
          "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
          "x-request-id": ctx.requestId,
        } });
      });
    }),
  };
}

export const privateMessageHandlers = createPrivateMessageHandlers(
  getDb, (request) => authHandlers().requireSession(request), () => serverEnv().CURSOR_SECRET,
);
