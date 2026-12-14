import { availableFor } from "./availability";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { PageQuery, Uuid } from "@/shared/contracts/common";
import { CaregiverAvailabilityInput, CaregiverInput, CaregiverModeration, CaregiverVersion } from "@/shared/contracts/caregiver-profile";
import { CaregiverListQuery, MIN_REVIEWS_FOR_AVERAGE, PublicCaregiverSummary } from "@/shared/contracts/caregivers";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, caregiverAvailability, caregiverProfiles, placementReviews, placements, users } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, parseQuery, withApi } from "../http/respond";
import { decodeCursor, encodeCursor } from "../http/cursor";
import { serverEnv } from "../env";
import { PUBLIC_CELL_DEG, publicCellCenter } from "../geo/public-cell";

type Dependencies = { db: () => Db; session: (request: Request) => Promise<SessionUser>; reviewer: (id: string) => boolean; secret: () => string };
const publicFields = {
  id: caregiverProfiles.id, username: users.username, serviceKinds: caregiverProfiles.serviceKinds, modes: caregiverProfiles.modes,
  capacity: caregiverProfiles.capacity, cellId: caregiverProfiles.publicCellId, label: caregiverProfiles.publicAreaLabel,
  pricingType: caregiverProfiles.pricingType, priceMinor: caregiverProfiles.priceMinor,
  currency: caregiverProfiles.currency, priceUnit: caregiverProfiles.priceUnit, home: caregiverProfiles.homeConditions,
  reviewCount: sql<number>`(select count(*)::int from placement_reviews r join placements p on p.id = r.placement_id
    where p.status = 'ended' and r.status = 'published' and r.subject_user_id = ${caregiverProfiles.userId}
      and p.caregiver_id = r.subject_user_id and p.requester_id = r.author_id)`,
  average: sql<number | null>`(select avg(r.rating)::float8 from placement_reviews r join placements p on p.id = r.placement_id
    where p.status = 'ended' and r.status = 'published' and r.subject_user_id = ${caregiverProfiles.userId}
      and p.caregiver_id = r.subject_user_id and p.requester_id = r.author_id)`,
  completed: sql<number>`(select count(*)::int from placements p where p.status = 'ended' and p.caregiver_id = ${caregiverProfiles.userId})`,
};

const publicProfiles = (db: Db) => db.select(publicFields).from(caregiverProfiles).innerJoin(users, eq(users.id, caregiverProfiles.userId));
type PublicProfileRow = Awaited<ReturnType<typeof publicProfiles>>[number];

function toPublic(row: PublicProfileRow, includeCenter = false) {
  const home = row.home as Record<string, unknown>;
  const parsed = PublicCaregiverSummary.safeParse({
    ...row,
    publicArea: { cellId: row.cellId, label: row.label, approximate: true,
      center: includeCenter && row.cellId ? publicCellCenter(row.cellId) : undefined },
    pricing: { type: row.pricingType, priceMinor: row.priceMinor, currency: row.currency, unit: row.priceUnit },
    home: { otherPets: home.otherPets ?? false, children: home.children ?? false, postOpCare: home.postOpCare ?? false,
      medication: home.medication ?? [] },
    trust: { source: "user_reviews", platformVerified: false, reviewsCount: row.reviewCount,
      averageRating: row.reviewCount < MIN_REVIEWS_FOR_AVERAGE ? null : row.average, completedPlacements: row.completed },
  });
  return parsed.success ? parsed.data : null;
}

export function createCaregiverHandlers(deps: Dependencies) {
  async function active(request: Request) {
    const actor = await deps.session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }
  const own = (db: Db, actor: string) => db.select().from(caregiverProfiles).where(eq(caregiverProfiles.userId, actor));

  return {
    me: withApi(async (request, ctx) => {
      const actor = await active(request);
      const db = deps.db();
      const [profile] = await own(db, actor);
      const availability = profile ? await db.select().from(caregiverAvailability)
        .where(eq(caregiverAvailability.profileId, profile.id)).orderBy(asc(caregiverAvailability.fromDate)) : [];
      return ok(ctx, profile ? { ...profile, availability } : null);
    }),
    save: withApi(async (request, ctx) => {
      const actor = await active(request);
      const { pricing, home, version, ...input } = await parseJson(request, CaregiverInput);
      const [ , x, y ] = input.publicCellId.split(":").map(Number);
      if (x! < -18000 || x! >= 18000 || y! < -9000 || y! >= 9000) throw new ApiError("VALIDATION_FAILED");
      if (pricing.type === "paid" && pricing.priceMinor > 2_147_483_647) throw new ApiError("VALIDATION_FAILED");
      const data = await deps.db().transaction(async (tx) => {
        await tx.select({ id: users.id }).from(users).where(eq(users.id, actor)).for("no key update");
        const [current] = await tx.select().from(caregiverProfiles).where(eq(caregiverProfiles.userId, actor)).for("update");
        if (current ? current.version !== version || current.status === "suspended" : version !== undefined) throw new ApiError("CONFLICT");
        const values = {
          ...input, serviceKinds: [...new Set(input.serviceKinds)], modes: [...new Set(input.modes)], homeConditions: home,
          pricingType: pricing.type, priceMinor: pricing.type === "paid" ? pricing.priceMinor : null,
          currency: pricing.type === "paid" ? pricing.currency : null, priceUnit: pricing.type === "paid" ? pricing.unit : null,
        };
        const [row] = current
          ? await tx.update(caregiverProfiles).set({ ...values, status: "draft", version: current.version + 1, updatedAt: new Date() })
            .where(eq(caregiverProfiles.id, current.id)).returning()
          : await tx.insert(caregiverProfiles).values({ ...values, userId: actor }).returning();
        return row;
      });
      return ok(ctx, data);
    }),
    submit: withApi(async (request, ctx) => {
      const actor = await active(request);
      const { version } = await parseJson(request, CaregiverVersion);
      const [row] = await deps.db().update(caregiverProfiles).set({ status: "pending_review", version: version + 1, updatedAt: new Date() })
        .where(and(eq(caregiverProfiles.userId, actor), eq(caregiverProfiles.version, version), eq(caregiverProfiles.status, "draft"))).returning();
      if (!row) throw new ApiError("CONFLICT");
      return ok(ctx, row);
    }),
    availability: withApi(async (request, ctx) => {
      const actor = await active(request);
      const { version, windows, weekdays } = await parseJson(request, CaregiverAvailabilityInput);
      const result = await deps.db().transaction(async (tx) => {
        const [profile] = await tx.update(caregiverProfiles).set({ version: version + 1, updatedAt: new Date() })
          .where(and(eq(caregiverProfiles.userId, actor), eq(caregiverProfiles.version, version),
            sql`${caregiverProfiles.status} <> 'suspended'`)).returning({ id: caregiverProfiles.id });
        if (!profile) throw new ApiError("CONFLICT");
        await tx.delete(caregiverAvailability).where(eq(caregiverAvailability.profileId, profile.id));
        if (windows.length) await tx.insert(caregiverAvailability).values(windows.map(({ from, to, closed }) => ({
          profileId: profile.id, fromDate: from, toDate: to, isClosed: closed,
        })));
        if (weekdays.length) await tx.insert(caregiverAvailability).values({ profileId: profile.id, weeklyPattern: [...new Set(weekdays)] });
        return { id: profile.id, version: version + 1, windows, weekdays };
      });
      return ok(ctx, result);
    }),
    moderate: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      if (!deps.reviewer(actor)) throw new ApiError("FORBIDDEN");
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const { decision, reason, version } = await parseJson(request, CaregiverModeration);
      const status = decision === "publish" ? "published" : decision === "reject" ? "rejected" : "suspended";
      const result = await deps.db().transaction(async (tx) => {
        const now = new Date();
        const [profile] = await tx.update(caregiverProfiles).set({ status, reviewedBy: actor, reviewedAt: now,
          reviewReason: reason, updatedAt: now, version: version + 1,
        }).where(and(eq(caregiverProfiles.id, id.data), eq(caregiverProfiles.version, version),
          eq(caregiverProfiles.status, decision === "suspend" ? "published" : "pending_review"),
          sql`${caregiverProfiles.userId} <> ${actor}::uuid`)).returning({ id: caregiverProfiles.id });
        if (!profile) throw new ApiError("CONFLICT");
        await tx.insert(auditLogs).values({ actorId: actor, action: "caregiver.content_reviewed", resourceKind: "caregiver_profile",
          resourceId: profile.id, requestId: ctx.requestId, changes: { status } });
        return { id: profile.id, status, version: version + 1 };
      });
      return ok(ctx, result);
    }),
    reviewQueue: withApi(async (request, ctx) => {
      const actor = await active(request);
      if (!deps.reviewer(actor)) throw new ApiError("FORBIDDEN");
      if (new URL(request.url).searchParams.get("suspended") === "1") {
        const stays = await deps.db().select({
          id: placements.id, profileId: caregiverProfiles.id, status: placements.status,
          from: placements.fromDate, to: placements.toDate,
        }).from(placements).innerJoin(caregiverProfiles, eq(caregiverProfiles.userId, placements.caregiverId))
          .where(and(eq(caregiverProfiles.status, "suspended"), inArray(placements.status, ["accepted", "in_care"]),
            sql`${placements.requestId} is not null`, sql`${caregiverProfiles.userId} <> ${actor}::uuid`))
          .orderBy(asc(placements.fromDate), asc(placements.id)).limit(50);
        return ok(ctx, stays);
      }
      const rows = await deps.db().select({
        id: caregiverProfiles.id, version: caregiverProfiles.version, publicCellId: caregiverProfiles.publicCellId,
        publicAreaLabel: caregiverProfiles.publicAreaLabel, home: caregiverProfiles.homeConditions,
        serviceKinds: caregiverProfiles.serviceKinds, modes: caregiverProfiles.modes, capacity: caregiverProfiles.capacity,
      }).from(caregiverProfiles).where(and(eq(caregiverProfiles.status, "pending_review"),
        sql`${caregiverProfiles.userId} <> ${actor}::uuid`))
        .orderBy(asc(caregiverProfiles.updatedAt), asc(caregiverProfiles.id)).limit(50);
      return ok(ctx, rows);
    }),
    detail: withApi<{ id: string }>(async (request, ctx) => {
      await active(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const [row] = await publicProfiles(deps.db()).where(and(eq(caregiverProfiles.id, id.data),
        eq(caregiverProfiles.status, "published"), eq(users.status, "active")));
      const dto = row ? toPublic(row) : null;
      if (!dto) throw new ApiError("NOT_FOUND");
      return ok(ctx, dto);
    }),
    reviews: withApi<{ id: string }>(async (request, ctx) => {
      await active(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const { cursor, limit } = parseQuery(request, PageQuery);
      const key = deps.secret() + ":caregiver-reviews:" + id.data.toLowerCase();
      const marker = cursor ? decodeCursor(cursor, key) : undefined;
      if (marker && !Uuid.safeParse(marker.id).success) throw new ApiError("INVALID_CURSOR");
      const db = deps.db();
      const [profile] = await db.select({ userId: caregiverProfiles.userId }).from(caregiverProfiles)
        .innerJoin(users, eq(users.id, caregiverProfiles.userId))
        .where(and(eq(caregiverProfiles.id, id.data), eq(caregiverProfiles.status, "published"), eq(users.status, "active")));
      if (!profile) throw new ApiError("NOT_FOUND");
      const rows = await db.select({
        id: placementReviews.id, rating: placementReviews.rating, body: placementReviews.body, publishedAt: placementReviews.publishedAt,
      }).from(placementReviews).innerJoin(placements, eq(placements.id, placementReviews.placementId)).where(and(
        eq(placementReviews.subjectUserId, profile.userId), eq(placementReviews.status, "published"), eq(placements.status, "ended"),
        eq(placements.caregiverId, profile.userId), eq(placements.requesterId, placementReviews.authorId),
        marker ? sql`${placementReviews.id} < ${marker.id}::uuid` : undefined,
      )).orderBy(desc(placementReviews.id)).limit(limit + 1);
      const page = rows.slice(0, limit);
      return ok(ctx, page, { nextCursor: rows.length > limit ? encodeCursor({ id: page.at(-1)!.id, sortKey: "" }, key) : null });
    }),
    browse: withApi(async (request, ctx) => {
      const query = parseQuery(request, CaregiverListQuery);
      if (query.area && query.bbox) throw new ApiError("VALIDATION_FAILED");
      if (Boolean(query.from) !== Boolean(query.to) || (query.from && query.to && (query.from >= query.to || Date.parse(query.to) - Date.parse(query.from) > 366 * 86_400_000))) throw new ApiError("VALIDATION_FAILED");
      const key = deps.secret() + ":caregivers";
      const cursor = query.cursor ? decodeCursor(query.cursor, key) : undefined;
      if (cursor && !Uuid.safeParse(cursor.id).success) throw new ApiError("INVALID_CURSOR");
      const { bbox } = query;
      const cell = caregiverProfiles.publicCellId;
      // Guard the casts so legacy cell identifiers cannot break viewport queries.
      const inViewport = bbox ? sql`case when ${cell} ~ ${String.raw`^g0\.01:-?[0-9]{1,5}:-?[0-9]{1,5}$`}
        then (split_part(${cell}, ':', 2)::numeric + 0.5) * ${PUBLIC_CELL_DEG} between ${bbox.minLng} and ${bbox.maxLng}
          and (split_part(${cell}, ':', 3)::numeric + 0.5) * ${PUBLIC_CELL_DEG} between ${bbox.minLat} and ${bbox.maxLat}
        else false end` : undefined;
      const conditions = and(
        eq(caregiverProfiles.status, "published"), eq(users.status, "active"),
        query.area ? eq(caregiverProfiles.publicCellId, query.area) : undefined,
        inViewport,
        query.kind ? sql`${query.kind} = any(${caregiverProfiles.serviceKinds})` : undefined,
        query.mode ? sql`${query.mode} = any(${caregiverProfiles.modes})` : undefined,
        query.pricing ? eq(caregiverProfiles.pricingType, query.pricing) : undefined,
        query.postOp === undefined ? undefined : sql`coalesce(${caregiverProfiles.homeConditions}->'postOpCare', 'false'::jsonb) = to_jsonb(${query.postOp}::boolean)`,
        query.minRating === undefined ? undefined : sql`${publicFields.reviewCount} >= ${MIN_REVIEWS_FOR_AVERAGE} and ${publicFields.average} >= ${query.minRating}`,
        cursor ? sql`${caregiverProfiles.id} > ${cursor.id}::uuid` : undefined,
        query.from && query.to ? availableFor(sql`${caregiverProfiles.id}`, query.from, query.to) : undefined,
      );
      const found = await publicProfiles(deps.db())
        .where(conditions).orderBy(asc(caregiverProfiles.id)).limit(query.limit + 1);
      const page = found.slice(0, query.limit);
      const rows = page.flatMap((row) => { const dto = toPublic(row, Boolean(bbox)); return dto ? [dto] : []; });
      return ok(ctx, rows, { nextCursor: found.length > query.limit ? encodeCursor({ id: page.at(-1)!.id, sortKey: "" }, key) : null });
    }),
  };
}

export const caregiverHandlers = createCaregiverHandlers({
  db: getDb, session: (request) => authHandlers().requireSession(request),
  reviewer: (id) => (process.env.CAREGIVER_REVIEWER_IDS ?? "").split(",").some((value) => value.trim().toLowerCase() === id),
  secret: () => serverEnv().CURSOR_SECRET,
});
