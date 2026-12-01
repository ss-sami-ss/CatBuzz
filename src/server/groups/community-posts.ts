import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { PageQuery, Uuid } from "@/shared/contracts/common";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { comments, posts, reactions, users } from "../db/schema";
import { serverEnv } from "../env";
import { ApiError } from "../http/api-error";
import { decodeCursor, encodeCursor } from "../http/cursor";
import { ok, parseJson, parseQuery, withApi } from "../http/respond";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type PostParams = { id: string };
const postBody = z.strictObject({ body: z.string().trim().min(1).max(2000) });
const commentBody = z.strictObject({ body: z.string().trim().min(1).max(1000) });
const reactionBody = z.strictObject({ liked: z.boolean() });
const publicPost = and(eq(posts.visibility, "public"), isNull(posts.groupId), eq(posts.moderation, "visible"), eq(users.status, "active"));

function postId(raw: string) {
  const parsed = Uuid.safeParse(raw);
  if (!parsed.success) throw new ApiError("NOT_FOUND");
  return parsed.data;
}

async function lockPublicPost(tx: Tx, id: string) {
  const [row] = await tx.select({ id: posts.id }).from(posts).innerJoin(users, eq(users.id, posts.authorId))
    .where(and(eq(posts.id, id), publicPost)).for("share", { of: [posts, users] });
  if (!row) throw new ApiError("NOT_FOUND");
}

export function createCommunityHandlers(database: () => Db, sessionFor: (request: Request) => Promise<SessionUser>, cursorSecret: () => string) {
  async function activeActor(request: Request) {
    const actor = await sessionFor(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    feed: withApi(async (request, ctx) => {
      const { limit, cursor } = parseQuery(request, PageQuery);
      const secret = cursorSecret() + ":community-feed";
      const marker = cursor ? decodeCursor(cursor, secret) : undefined;
      const rows = await database().select({
        id: posts.id, body: posts.body, username: users.username, createdAt: posts.createdAt,
        sortKey: sql<string>`${posts.createdAt}::text`,
        likes: sql<number>`(select count(*)::int from reactions where post_id = ${posts.id} and type = 'like')`,
      }).from(posts).innerJoin(users, eq(users.id, posts.authorId)).where(and(
        publicPost, marker ? sql`(${posts.createdAt}, ${posts.id}) < (${marker.sortKey}::timestamptz, ${marker.id}::uuid)` : undefined,
      )).orderBy(desc(posts.createdAt), desc(posts.id)).limit(limit + 1);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return ok(ctx, page.map(({ id, body, username, createdAt, likes }) => ({ id, body, username, createdAt, likes })), {
        nextCursor: last && rows.length > limit ? encodeCursor(last, secret) : null,
      });
    }),

    create: withApi(async (request, ctx) => {
      const authorId = await activeActor(request);
      const { body } = await parseJson(request, postBody);
      const [row] = await database().insert(posts).values({ authorId, body, visibility: "public" }).returning({ id: posts.id });
      return ok(ctx, row!, { status: 201 });
    }),

    react: withApi<PostParams>(async (request, ctx) => {
      const userId = await activeActor(request);
      const id = postId(ctx.params.id);
      const { liked } = await parseJson(request, reactionBody);
      await database().transaction(async (tx) => {
        await lockPublicPost(tx, id);
        if (liked) await tx.insert(reactions).values({ postId: id, userId, type: "like" }).onConflictDoNothing();
        else await tx.delete(reactions).where(and(eq(reactions.postId, id), eq(reactions.userId, userId), eq(reactions.type, "like")));
      });
      return ok(ctx, { liked });
    }),

    comment: withApi<PostParams>(async (request, ctx) => {
      const authorId = await activeActor(request);
      const id = postId(ctx.params.id);
      const { body } = await parseJson(request, commentBody);
      const row = await database().transaction(async (tx) => {
        await lockPublicPost(tx, id);
        const [saved] = await tx.insert(comments).values({ postId: id, authorId, body }).returning({ id: comments.id });
        return saved!;
      });
      return ok(ctx, row, { status: 201 });
    }),

    readComments: withApi<PostParams>(async (_request, ctx) => {
      const id = postId(ctx.params.id);
      const rows = await database().transaction(async (tx) => {
        await lockPublicPost(tx, id);
        return tx.select({ id: comments.id, body: comments.body, username: users.username, createdAt: comments.createdAt })
          .from(comments).innerJoin(users, eq(users.id, comments.authorId)).where(and(
            eq(comments.postId, id), eq(comments.moderation, "visible"), eq(users.status, "active"),
          )).orderBy(desc(comments.createdAt), desc(comments.id)).limit(50);
      });
      return ok(ctx, rows);
    }),
  };
}

export const communityHandlers = createCommunityHandlers(getDb, (request) => authHandlers().requireSession(request), () => serverEnv().AUTH_SECRET);
