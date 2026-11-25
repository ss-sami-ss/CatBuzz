import { and, desc, eq, sql } from "drizzle-orm";
import { IsoDateTime, PageQuery, Uuid } from "@/shared/contracts/common";
import { NotificationPreferences } from "@/shared/contracts/notifications";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { notificationPreferences, notifications } from "../db/schema";
import { ApiError } from "../http/api-error";
import { decodeCursor, encodeCursor } from "../http/cursor";
import { ok, parseJson, parseQuery, withApi } from "../http/respond";
import { serverEnv } from "../env";

export function createNotificationHandlers(db: () => Db, session: (request: Request) => Promise<SessionUser>, secret: () => string) {
  async function active(request: Request) {
    const actor = await session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    list: withApi(async (request, ctx) => {
      const actor = await active(request);
      const { cursor, limit } = parseQuery(request, PageQuery);
      const key = secret() + ":inbox:" + actor;
      const position = cursor ? decodeCursor(cursor, key) : undefined;
      if (position && (!IsoDateTime.safeParse(position.sortKey).success || !Uuid.safeParse(position.id).success)) {
        throw new ApiError("INVALID_CURSOR");
      }
      const rows = await db().select({
        id: notifications.id, eventType: notifications.eventType, readAt: notifications.readAt,
        createdAt: sql<string>`to_char(${notifications.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      }).from(notifications).where(and(eq(notifications.recipientId, actor),
        position ? sql`(${notifications.createdAt}, ${notifications.id}) < (${position.sortKey}::timestamptz, ${position.id}::uuid)` : undefined,
      )).orderBy(desc(notifications.createdAt), desc(notifications.id)).limit(limit + 1);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return ok(ctx, page, { nextCursor: last && rows.length > limit ? encodeCursor({ id: last.id, sortKey: last.createdAt }, key) : null });
    }),
    read: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const [row] = await db().update(notifications).set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
        .where(and(eq(notifications.id, id.data), eq(notifications.recipientId, actor)))
        .returning({ id: notifications.id, readAt: notifications.readAt });
      if (!row) throw new ApiError("NOT_FOUND");
      return ok(ctx, row);
    }),
    preferences: withApi(async (request, ctx) => {
      const actor = await active(request);
      const [row] = await db().select().from(notificationPreferences).where(eq(notificationPreferences.userId, actor));
      return ok(ctx, { urgent: row?.urgent ?? true, quietStart: row?.quietStart?.slice(0, 5) ?? null, quietEnd: row?.quietEnd?.slice(0, 5) ?? null });
    }),
    savePreferences: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, NotificationPreferences);
      await db().insert(notificationPreferences).values({ userId: actor, ...input })
        .onConflictDoUpdate({ target: notificationPreferences.userId, set: input });
      return ok(ctx, input);
    }),
  };
}

export const notificationHandlers = createNotificationHandlers(getDb,
  (request) => authHandlers().requireSession(request), () => serverEnv().CURSOR_SECRET,
);
