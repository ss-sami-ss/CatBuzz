import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { PageQuery, Uuid } from "@/shared/contracts/common";
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from "@/shared/contracts/uploads";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { readSessionToken } from "../auth/session-cookie";
import { getDb, type Db } from "../db/client";
import { auditLogs, comments, media, moderationReports, posts, reactions, users } from "../db/schema";
import { serverEnv } from "../env";
import { ApiError } from "../http/api-error";
import { decodeCursor, encodeCursor } from "../http/cursor";
import { noContent, ok, parseJson, parseQuery, withApi } from "../http/respond";
import { getMediaStorage, type MediaStorage } from "../media/storage";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type PostParams = { id: string };
const postBody = z.strictObject({ body: z.string().trim().min(1).max(2000), mediaIds: z.array(Uuid).max(4).default([]) });
const commentBody = z.strictObject({ body: z.string().trim().min(1).max(1000) });
const reactionBody = z.strictObject({ liked: z.boolean() });
const reportBody = z.strictObject({ category: z.enum(["abuse", "privacy", "spam", "other"]),
  description: z.string().trim().min(5).max(1000) });
const decisionBody = z.strictObject({ decision: z.enum(["hide", "dismiss"]), reason: z.string().trim().min(2).max(500) });
const publicPost = and(eq(posts.visibility, "public"), isNull(posts.groupId), eq(posts.moderation, "visible"), eq(users.status, "active"));
const readyVideo = and(eq(media.mime, "video/mp4"),
  sql`${media.storageKey} = 'ready/videos/' || ${media.id}::text || '.mp4'`, sql`${media.sizeBytes} <= ${MAX_VIDEO_BYTES}`);
const videoThumbnail = alias(media, "video_thumbnail");

function byteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || start >= size || start > end) return null;
  return { start, end };
}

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

export function createCommunityHandlers(database: () => Db, sessionFor: (request: Request) => Promise<SessionUser>, cursorSecret: () => string,
  reviewer: (id: string) => boolean = () => false, storage: () => Pick<MediaStorage, "read"> = getMediaStorage) {
  async function activeActor(request: Request) {
    const actor = await sessionFor(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  function videoAsset(thumbnail: boolean) {
    return withApi<{ id: string; mediaId: string }>(async (request, ctx) => {
      const id = postId(ctx.params.id);
      const mediaId = postId(ctx.params.mediaId);
      const fields = thumbnail ? videoThumbnail : media;
      const [row] = await database().select({ key: fields.storageKey, size: fields.sizeBytes }).from(posts)
        .innerJoin(users, eq(users.id, posts.authorId)).innerJoin(media, sql`${media.id} = any(${posts.mediaIds})`)
        .leftJoin(videoThumbnail, and(eq(videoThumbnail.derivedFrom, media.id), eq(videoThumbnail.ownerId, media.ownerId),
          eq(videoThumbnail.status, "ready"), eq(videoThumbnail.mime, "image/jpeg"),
          eq(videoThumbnail.storageKey, "ready/video-thumbnails/" + mediaId + ".jpg"),
          sql`${videoThumbnail.sizeBytes} <= ${MAX_VIDEO_BYTES}`))
        .where(and(eq(posts.id, id), publicPost, eq(media.id, mediaId), eq(media.ownerId, posts.authorId),
          eq(media.status, "ready"), eq(media.visibility, "public"), readyVideo));
      if (!row?.key || !row.size) throw new ApiError("NOT_FOUND");
      const headers = new Headers({ "Content-Type": thumbnail ? "image/jpeg" : "video/mp4",
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      if (!thumbnail) headers.set("Accept-Ranges", "bytes");
      const requested = thumbnail ? null : request.headers.get("Range");
      const range = requested ? byteRange(requested, row.size) : null;
      if (requested && !range) {
        headers.set("Content-Range", `bytes */${row.size}`);
        return new Response(null, { status: 416, headers });
      }
      const size = range ? range.end - range.start + 1 : row.size;
      const bytes = await storage().read(row.key, size, range ?? undefined);
      if (!bytes || bytes.byteLength !== size) throw new ApiError("SERVICE_UNAVAILABLE");
      if (range) headers.set("Content-Range", `bytes ${range.start}-${range.end}/${row.size}`);
      headers.set("Content-Length", String(size));
      return new Response(new Uint8Array(bytes), { status: range ? 206 : 200, headers });
    });
  }

  return {
    video: videoAsset(false),
    thumbnail: videoAsset(true),
    remove: withApi<PostParams>(async (request, ctx) => {
      const actor = await activeActor(request);
      const id = postId(ctx.params.id);
      await database().transaction(async (tx) => {
        const [row] = await tx.select({ moderation: posts.moderation }).from(posts).where(and(
          eq(posts.id, id), eq(posts.authorId, actor), eq(posts.visibility, "public"), isNull(posts.groupId),
        )).for("update");
        if (!row) throw new ApiError("NOT_FOUND");
        if (row.moderation === "removed") return;
        await tx.update(posts).set({ moderation: "removed" }).where(eq(posts.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "community.post_removed", resourceKind: "post",
          resourceId: id, requestId: ctx.requestId, changes: {} });
      });
      return noContent(ctx);
    }),

    report: withApi<PostParams>(async (request, ctx) => {
      const actor = await activeActor(request);
      const id = postId(ctx.params.id);
      const input = await parseJson(request, reportBody);
      const report = await database().transaction(async (tx) => {
        const [post] = await tx.select({ authorId: posts.authorId }).from(posts).innerJoin(users, eq(users.id, posts.authorId))
          .where(and(eq(posts.id, id), publicPost)).for("update", { of: posts });
        if (!post) throw new ApiError("NOT_FOUND");
        if (post.authorId === actor) throw new ApiError("FORBIDDEN");
        const [prior] = await tx.select({ id: moderationReports.id }).from(moderationReports).where(and(
          eq(moderationReports.targetKind, "post"), eq(moderationReports.targetId, id), eq(moderationReports.reporterId, actor),
          inArray(moderationReports.status, ["open", "reviewing"]),
        )).limit(1);
        if (prior) return prior;
        const [saved] = await tx.insert(moderationReports).values({ ...input, targetKind: "post", targetId: id, reporterId: actor })
          .returning({ id: moderationReports.id });
        return saved!;
      });
      return ok(ctx, report, { status: 201 });
    }),

    reports: withApi(async (request, ctx) => {
      const actor = await activeActor(request);
      if (!reviewer(actor)) throw new ApiError("FORBIDDEN");
      const rows = await database().select({
        id: moderationReports.id, postId: moderationReports.targetId, category: moderationReports.category,
        description: moderationReports.description, body: posts.body, moderation: posts.moderation,
      }).from(moderationReports).innerJoin(posts, eq(posts.id, moderationReports.targetId)).where(and(
        eq(moderationReports.targetKind, "post"), inArray(moderationReports.status, ["open", "reviewing"]),
        eq(posts.visibility, "public"), isNull(posts.groupId),
      )).orderBy(asc(moderationReports.createdAt), asc(moderationReports.id)).limit(50);
      return ok(ctx, rows);
    }),

    decideReport: withApi<PostParams>(async (request, ctx) => {
      const actor = await activeActor(request);
      if (!reviewer(actor)) throw new ApiError("FORBIDDEN");
      const id = postId(ctx.params.id);
      const { decision, reason } = await parseJson(request, decisionBody);
      const status = decision === "hide" ? "actioned" : "dismissed";
      await database().transaction(async (tx) => {
        const [report] = await tx.select().from(moderationReports).where(and(
          eq(moderationReports.id, id), eq(moderationReports.targetKind, "post"),
        )).for("update");
        if (!report) throw new ApiError("NOT_FOUND");
        if (report.reporterId === actor || !["open", "reviewing"].includes(report.status)) throw new ApiError("CONFLICT");
        const [post] = await tx.select({ authorId: posts.authorId, moderation: posts.moderation }).from(posts)
          .where(and(eq(posts.id, report.targetId), eq(posts.visibility, "public"), isNull(posts.groupId))).for("update");
        if (!post) throw new ApiError("NOT_FOUND");
        if (post.authorId === actor) throw new ApiError("FORBIDDEN");
        if (decision === "hide" && post.moderation !== "removed") {
          await tx.update(posts).set({ moderation: "hidden" }).where(eq(posts.id, report.targetId));
        }
        await tx.update(moderationReports).set({ status, moderatorId: actor, decisionReason: reason, decidedAt: new Date() })
          .where(eq(moderationReports.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "community.report_decided", resourceKind: "moderation_report",
          resourceId: id, requestId: ctx.requestId, changes: { status } });
      });
      return ok(ctx, { id, status });
    }),
    feed: withApi(async (request, ctx) => {
      const { limit, cursor } = parseQuery(request, PageQuery);
      let viewerId: string | null = null;
      if (readSessionToken(request)) {
        try {
          const viewer = await sessionFor(request);
          if (viewer.status === "active") viewerId = viewer.userId;
        } catch (error) {
          if (!(error instanceof ApiError) || error.code !== "UNAUTHENTICATED") throw error;
        }
      }
      const secret = cursorSecret() + ":community-feed";
      const marker = cursor ? decodeCursor(cursor, secret) : undefined;
      const rows = await database().select({
        id: posts.id, authorId: posts.authorId, body: posts.body, username: users.username, createdAt: posts.createdAt, mediaIds: posts.mediaIds,
        videoIds: sql<string[]>`array(select ${media.id} from ${media}
          where ${media.id} = any(${posts.mediaIds}) and ${media.mime} = 'video/mp4')`,
        sortKey: sql<string>`${posts.createdAt}::text`,
        likes: sql<number>`(select count(*)::int from reactions where post_id = ${posts.id} and type = 'like')`,
        liked: sql<boolean>`exists (select 1 from reactions where post_id = ${posts.id} and user_id = ${viewerId}::uuid and type = 'like')`,
      }).from(posts).innerJoin(users, eq(users.id, posts.authorId)).where(and(
        publicPost, marker ? sql`(${posts.createdAt}, ${posts.id}) < (${marker.sortKey}::timestamptz, ${marker.id}::uuid)` : undefined,
      )).orderBy(desc(posts.createdAt), desc(posts.id)).limit(limit + 1);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return ok(ctx, page.map(({ id, authorId, body, username, createdAt, likes, liked, mediaIds, videoIds }) => ({
        id, body, username, createdAt, likes, liked, canRemove: authorId === viewerId,
        photoUrls: mediaIds.filter((mediaId) => !videoIds.includes(mediaId)).map((mediaId) => `/api/v1/community/posts/${id}/images/${mediaId}`),
        videos: mediaIds.filter((mediaId) => videoIds.includes(mediaId)).map((mediaId) => ({
          url: `/api/v1/community/posts/${id}/videos/${mediaId}`,
          posterUrl: `/api/v1/community/posts/${id}/videos/${mediaId}/thumbnail`,
        })),
      })), {
        nextCursor: last && rows.length > limit ? encodeCursor(last, secret) : null,
      });
    }),

    create: withApi(async (request, ctx) => {
      const authorId = await activeActor(request);
      const input = await parseJson(request, postBody);
      const mediaIds = [...new Set(input.mediaIds.map((id) => id.toLowerCase()))];
      const row = await database().transaction(async (tx) => {
        if (mediaIds.length) {
          const files = await tx.select({ id: media.id }).from(media).where(and(
            inArray(media.id, mediaIds), eq(media.ownerId, authorId), eq(media.status, "ready"), eq(media.visibility, "private"),
            or(and(eq(media.mime, "image/jpeg"), sql`${media.storageKey} = 'ready/images/' || ${media.id}::text || '.jpg'`), readyVideo),
          )).orderBy(media.id).for("update");
          if (files.length !== mediaIds.length) throw new ApiError("FORBIDDEN");
          const ids = sql`array[${sql.join(mediaIds.map((id) => sql`${id}`), sql`, `)}]::uuid[]`;
          const [usage] = await tx.execute<{ attached: boolean }>(sql`
            select exists (
              select 1 from cat_media where media_id = any(${ids})
              union all select 1 from veterinary_attachments where media_id = any(${ids})
              union all select 1 from ownership_claims where proof_media_id = any(${ids})
              union all select 1 from professional_credentials where evidence_media_id = any(${ids})
              union all select 1 from expenses where original_invoice_media_id = any(${ids}) or redacted_invoice_media_id = any(${ids})
              union all select 1 from in_kind_deliveries where evidence_media_id = any(${ids})
              union all select 1 from help_evidence where media_id = any(${ids})
              union all select 1 from mission_updates where evidence_media_ids && ${ids}
              union all select 1 from placement_reports where media_ids && ${ids}
              union all select 1 from posts where media_ids && ${ids}
            ) as attached
          `);
          if (usage?.attached) throw new ApiError("CONFLICT");
          await tx.update(media).set({ visibility: "public" }).where(inArray(media.id, mediaIds));
        }
        const [saved] = await tx.insert(posts).values({ authorId, body: input.body, mediaIds, visibility: "public" }).returning({ id: posts.id });
        return saved!;
      });
      return ok(ctx, row, { status: 201 });
    }),

    image: withApi<{ id: string; mediaId: string }>(async (_request, ctx) => {
      const id = postId(ctx.params.id);
      const mediaId = postId(ctx.params.mediaId);
      const [row] = await database().select({ key: media.storageKey, size: media.sizeBytes }).from(posts)
        .innerJoin(users, eq(users.id, posts.authorId)).innerJoin(media, sql`${media.id} = any(${posts.mediaIds})`)
        .where(and(eq(posts.id, id), publicPost, eq(media.id, mediaId), eq(media.ownerId, posts.authorId),
          eq(media.status, "ready"), eq(media.visibility, "public"), eq(media.mime, "image/jpeg"),
          eq(media.storageKey, "ready/images/" + mediaId + ".jpg"), sql`${media.sizeBytes} <= ${MAX_IMAGE_BYTES}`));
      if (!row) throw new ApiError("NOT_FOUND");
      const bytes = await storage().read(row.key, row.size);
      if (!bytes || bytes.byteLength !== row.size) throw new ApiError("SERVICE_UNAVAILABLE");
      return new Response(new Uint8Array(bytes), { headers: {
        "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      } });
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

export const communityHandlers = createCommunityHandlers(getDb, (request) => authHandlers().requireSession(request),
  () => serverEnv().AUTH_SECRET, (id) => serverEnv().TRIAGE_REVIEWER_IDS.has(id));
