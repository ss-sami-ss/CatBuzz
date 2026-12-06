import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { Uuid } from "@/shared/contracts/common";
import { DailyPlacementReport, PlacementEnd, PlacementFollowupPlan, PlacementFollowupUpdate, PlacementHandover, PlacementReview } from "@/shared/contracts/placement-care";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { adoptionApplications, adoptionListings, auditLogs, cats, healthRecords, media, ownershipClaims, placementCats, placementFollowups, placementReports, placementReviews, placements } from "../db/schema";
import { ApiError } from "../http/api-error";
import { getMediaStorage } from "../media/storage";
import { ok, parseJson, withApi } from "../http/respond";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Params = { id: string };
type EndOutcome = NonNullable<(typeof placements.$inferSelect)["endOutcome"]>;
type Stay = typeof placements.$inferSelect;
const reviewWindowMs = 14 * 86_400_000;
const localDate = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Tehran" });

function handoverWindow(row: { fromDate: string; toDate: string | null }, now: Date) {
  const day = localDate.format(now);
  if (day < row.fromDate) return "early";
  if (row.toDate !== null && day >= row.toDate) return "expired";
  return "open";
}
function endConfirmations(db: Pick<Db, "selectDistinctOn">, id: string, parties: string[]) {
  return db.selectDistinctOn([auditLogs.actorId], { actor: auditLogs.actorId,
    outcome: sql<EndOutcome>`${auditLogs.changes}->>'outcome'`,
    destinationId: sql<string | null>`${auditLogs.changes}->>'destinationId'`,
  }).from(auditLogs).where(and(eq(auditLogs.resourceKind, "placement"), eq(auditLogs.resourceId, id),
    eq(auditLogs.action, "placement.end_confirmed"), inArray(auditLogs.actorId, parties)))
    .orderBy(auditLogs.actorId, sql`(${auditLogs.changes}->>'version')::int desc nulls last`, desc(auditLogs.occurredAt), desc(auditLogs.id));
}

function transferDestinations(db: Pick<Db, "select">, source: Stay, day: string, destinationId?: string) {
  const members = (id: string | typeof placements.id) => sql`array(
    select pc.cat_id from placement_cats pc where pc.placement_id = ${id} and pc.active order by pc.cat_id
  )`;
  return db.select({ id: placements.id, fromDate: placements.fromDate, toDate: placements.toDate }).from(placements)
    .where(and(eq(placements.kind, "foster"), eq(placements.status, "accepted"), ne(placements.id, source.id),
      eq(placements.requesterId, source.requesterId), ne(placements.caregiverId, source.caregiverId),
      sql`${placements.toDate} > ${day}::date`, sql`${members(placements.id)} = ${members(source.id)}`,
      sql`cardinality(${members(source.id)}) > 0`, destinationId ? eq(placements.id, destinationId) : undefined,
    )).orderBy(asc(placements.fromDate), asc(placements.id)).limit(destinationId ? 1 : 50);
}

function idFrom({ id }: Params) {
  const parsed = Uuid.safeParse(id);
  if (!parsed.success) throw new ApiError("NOT_FOUND");
  return parsed.data;
}

async function lock(tx: Tx, id: string, actor: string) {
  const [row] = await tx.select().from(placements).where(eq(placements.id, id)).for("update");
  if (!row || (row.caregiverId !== actor && row.requesterId !== actor)) throw new ApiError("NOT_FOUND");
  return row;
}

async function lockPlacedCats(tx: Tx, id: string) {
  const rows = await tx.select({ id: cats.id }).from(placementCats).innerJoin(cats, eq(placementCats.catId, cats.id))
    .where(eq(placementCats.placementId, id)).orderBy(cats.id).for("update", { of: cats });
  return rows.map(({ id }) => id);
}

async function hasOwnershipDispute(tx: Tx, catIds: string[]) {
  const [claim] = await tx.select({ id: ownershipClaims.id }).from(ownershipClaims).where(and(
    inArray(ownershipClaims.catId, catIds), inArray(ownershipClaims.status, ["open", "reviewing", "approved"]),
  )).limit(1);
  return Boolean(claim);
}

export function createPlacementCareHandlers(db: () => Db, session: (request: Request) => Promise<SessionUser>, clock: () => Date) {
  async function active(request: Request) {
    const actor = await session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    followups: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const rows = await db().transaction(async (tx) => {
        const stay = await lock(tx, id, actor);
        if (stay.kind !== "permanent" || !["in_care", "ended"].includes(stay.status)) throw new ApiError("NOT_FOUND");
        return tx.select().from(placementFollowups).where(eq(placementFollowups.placementId, id))
          .orderBy(desc(placementFollowups.scheduledDate), desc(placementFollowups.id)).limit(50);
      });
      return ok(ctx, rows);
    }),
    proposeFollowup: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const { scheduledDate } = await parseJson(request, PlacementFollowupPlan);
      const result = await db().transaction(async (tx) => {
        const stay = await lock(tx, id, actor);
        if (stay.kind !== "permanent" || stay.status !== "in_care" || stay.requesterId !== actor) throw new ApiError("NOT_FOUND");
        const [existing] = await tx.select().from(placementFollowups).where(and(
          eq(placementFollowups.placementId, id), eq(placementFollowups.scheduledDate, scheduledDate)));
        if (existing) return { row: existing, created: false };
        if (scheduledDate < localDate.format(clock())) throw new ApiError("VALIDATION_FAILED");
        const [row] = await tx.insert(placementFollowups).values({ placementId: id, scheduledDate }).returning();
        await tx.insert(auditLogs).values({ actorId: actor, action: "placement.followup_proposed", resourceKind: "placement_followup",
          resourceId: row!.id, requestId: ctx.requestId, changes: {} });
        return { row: row!, created: true };
      });
      return ok(ctx, result.row, { status: result.created ? 201 : 200 });
    }),
    updateFollowup: withApi<Params & { followupId: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const followupId = idFrom({ id: ctx.params.followupId });
      const input = await parseJson(request, PlacementFollowupUpdate);
      const result = await db().transaction(async (tx) => {
        const stay = await lock(tx, id, actor);
        if (stay.kind !== "permanent" || stay.status !== "in_care") throw new ApiError("NOT_FOUND");
        if (input.action !== "revoke" && stay.caregiverId !== actor) throw new ApiError("FORBIDDEN");
        const [row] = await tx.select().from(placementFollowups).where(and(
          eq(placementFollowups.id, followupId), eq(placementFollowups.placementId, id)));
        if (!row) throw new ApiError("NOT_FOUND");
        const allowed = input.action === "agree" ? row.status === "proposed" :
          input.action === "revoke" ? ["proposed", "agreed"].includes(row.status) : row.status === "agreed";
        if (!allowed || row.version !== input.version) throw new ApiError("CONFLICT");
        const now = clock();
        if (input.action === "complete" && row.scheduledDate > localDate.format(now)) throw new ApiError("VALIDATION_FAILED");
        const status = input.action === "agree" ? "agreed" : input.action === "revoke" ? "revoked" : "completed";
        const [saved] = await tx.update(placementFollowups).set({
          status, version: row.version + 1,
          ...(input.action === "complete" && { outcome: input.outcome, note: input.note, completedAt: now }),
        }).where(eq(placementFollowups.id, followupId)).returning();
        await tx.insert(auditLogs).values({ actorId: actor, action: "placement.followup_updated", resourceKind: "placement_followup",
          resourceId: followupId, requestId: ctx.requestId, changes: { status } });
        return saved!;
      });
      return ok(ctx, result);
    }),
    instructions: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const records = await db().transaction(async (tx) => {
        const row = await lock(tx, id, actor);
        const day = localDate.format(clock());
        if (row.kind !== "foster" || row.status !== "in_care" || day < row.fromDate ||
          (row.toDate !== null && day >= row.toDate)) throw new ApiError("NOT_FOUND");

        return tx.select({
          id: healthRecords.id, catId: healthRecords.catId, occurredAt: healthRecords.occurredAt,
          note: sql<string>`${healthRecords.details}->>'note'`,
        }).from(placementCats).innerJoin(cats, eq(cats.id, placementCats.catId))
          .innerJoin(healthRecords, eq(healthRecords.catId, cats.id))
          .where(and(eq(placementCats.placementId, id), eq(placementCats.active, true),
            eq(cats.custody, "street"), eq(cats.lifecycle, "active"), sql`${cats.archivedAt} is null`,
            eq(cats.createdBy, row.requesterId), eq(healthRecords.category, "care_instruction"),
            eq(healthRecords.source, "vet"), eq(healthRecords.visibility, "private"),
            sql`jsonb_typeof(${healthRecords.details}->'note') = 'string'`,
            sql`not exists (select 1 from health_records revision where revision.amends_record_id = ${healthRecords.id}
              and revision.category = 'care_instruction' and revision.source = 'vet')`))
          .orderBy(desc(healthRecords.occurredAt), desc(healthRecords.id)).limit(50);
      });
      return ok(ctx, records);
    }),
    detail: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const [row] = await db().select().from(placements).where(eq(placements.id, id));
      if (!row || (row.caregiverId !== actor && row.requesterId !== actor)) throw new ApiError("NOT_FOUND");
      const other = row.requesterId === actor ? row.caregiverId : row.requesterId;
      const [members, confirmations, destinations] = await Promise.all([
        db().select({ id: cats.id, name: cats.currentName }).from(placementCats)
          .innerJoin(cats, eq(cats.id, placementCats.catId)).where(eq(placementCats.placementId, id)).orderBy(cats.id),
        ["in_care", "ended"].includes(row.status) ? endConfirmations(db(), id, [actor, other]) : [],
        row.kind === "foster" && row.status === "in_care" ? transferDestinations(db(), row, localDate.format(clock())) : [],
      ]);
      const mine = confirmations.find((item) => item.actor === actor);
      const counterpart = confirmations.find((item) => item.actor === other);
      return ok(ctx, { ...row, role: row.caregiverId === actor ? "caregiver" : "requester",
        catIds: members.map(({ id }) => id), cats: members, checkoutAvailable: false,
        handoverWindow: row.status === "accepted" ? handoverWindow(row, clock()) : null,
        endConfirmations: { mine: mine?.outcome ?? null, other: counterpart?.outcome ?? null,
          mineDestination: mine?.destinationId ?? null, otherDestination: counterpart?.destinationId ?? null },
        transferDestinations: destinations,
        transferPlacementId: row.endOutcome === "transferred" && row.requesterId === actor ? mine?.destinationId ?? null : null });
    }),
    handover: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const { version } = await parseJson(request, PlacementHandover);
      const data = await db().transaction(async (tx) => {
        const row = await lock(tx, id, actor);
        const now = clock();
        if (row.version !== version || row.status !== "accepted" || handoverWindow(row, now) !== "open") throw new ApiError("CONFLICT");
        if (await hasOwnershipDispute(tx, await lockPlacedCats(tx, id))) throw new ApiError("CONFLICT");
        const caregiverHandoverAt = row.caregiverId === actor ? row.caregiverHandoverAt ?? now : row.caregiverHandoverAt;
        const requesterHandoverAt = row.requesterId === actor ? row.requesterHandoverAt ?? now : row.requesterHandoverAt;
        if (caregiverHandoverAt === row.caregiverHandoverAt && requesterHandoverAt === row.requesterHandoverAt) return row;
        const status = caregiverHandoverAt && requesterHandoverAt ? "in_care" : "accepted";
        const [saved] = await tx.update(placements).set({ caregiverHandoverAt, requesterHandoverAt, status, version: version + 1 })
          .where(eq(placements.id, id)).returning();
        await tx.insert(auditLogs).values({ actorId: actor, action: "placement.handover_confirmed", resourceKind: "placement",
          resourceId: id, requestId: ctx.requestId, changes: { status } });
        return saved!;
      });
      return ok(ctx, data);
    }),
    reports: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const [row] = await db().select({ requester: placements.requesterId, caregiver: placements.caregiverId })
        .from(placements).where(eq(placements.id, id));
      if (!row || (row.requester !== actor && row.caregiver !== actor)) throw new ApiError("NOT_FOUND");
      const reports = await db().select({
        id: placementReports.id, reportDate: placementReports.reportDate, timezone: placementReports.timezone,
        note: placementReports.note, checklist: placementReports.checklist, mediaIds: placementReports.mediaIds,
      }).from(placementReports).where(eq(placementReports.placementId, id))
        .orderBy(desc(placementReports.reportDate), desc(placementReports.id)).limit(100);
      return ok(ctx, reports.map(({ mediaIds, ...report }) => ({ ...report,
        photoUrls: mediaIds.map((mediaId) => "/api/v1/placements/" + id + "/report-images/" + mediaId),
      })));
    }),
    reportImage: withApi<{ id: string; mediaId: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const mediaId = idFrom({ id: ctx.params.mediaId });
      const [row] = await db().select({ key: media.storageKey }).from(placementReports)
        .innerJoin(placements, eq(placementReports.placementId, placements.id))
        .innerJoin(media, sql`${media.id} = any(${placementReports.mediaIds})`)
        .where(and(eq(placements.id, id), eq(media.id, mediaId), eq(media.status, "ready"), eq(media.visibility, "private"),
          eq(media.mime, "image/jpeg"), sql`(${placements.caregiverId} = ${actor}::uuid or ${placements.requesterId} = ${actor}::uuid)`,
        )).limit(1);
      if (!row) throw new ApiError("NOT_FOUND");
      const bytes = await getMediaStorage().read(row.key, 8 * 1024 * 1024);
      if (!bytes) throw new ApiError("NOT_FOUND");
      return new Response(new Uint8Array(bytes), { headers: {
        "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "x-request-id": ctx.requestId,
      } });
    }),
    report: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const input = await parseJson(request, DailyPlacementReport);
      const result = await db().transaction(async (tx) => {
        const row = await lock(tx, id, actor);
        if (row.caregiverId !== actor) throw new ApiError("FORBIDDEN");
        if (row.status !== "in_care") throw new ApiError("CONFLICT");
        const reportDate = localDate.format(clock());
        const ids = [...new Set(input.mediaIds.map((value) => value.toLowerCase()))];
        if (ids.length) {
          const files = await tx.select({ id: media.id }).from(media).where(and(
            inArray(media.id, ids), eq(media.ownerId, actor), eq(media.status, "ready"), eq(media.visibility, "private"),
            eq(media.mime, "image/jpeg"),
          )).orderBy(media.id).for("update");
          if (files.length !== ids.length) throw new ApiError("FORBIDDEN");
          const uuidArray = sql`array[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::uuid[]`;
          const [usage] = await tx.execute<{ attached: boolean }>(sql`
            select exists (
              select 1 from expenses where original_invoice_media_id = any(${uuidArray}) or redacted_invoice_media_id = any(${uuidArray})
              union all select 1 from ownership_claims where proof_media_id = any(${uuidArray})
              union all select 1 from in_kind_deliveries where evidence_media_id = any(${uuidArray})
              union all select 1 from help_evidence where media_id = any(${uuidArray})
              union all select 1 from mission_updates where evidence_media_ids && ${uuidArray}
              union all select 1 from cat_media where media_id = any(${uuidArray})
              union all select 1 from placement_reports where media_ids && ${uuidArray}
            ) as attached
          `);
          if (usage?.attached) throw new ApiError("CONFLICT");
        }
        const [saved] = await tx.insert(placementReports).values({
          ...input, placementId: id, authorId: actor, reportDate, mediaIds: ids,
        }).onConflictDoNothing().returning({ id: placementReports.id, reportDate: placementReports.reportDate });
        if (!saved) throw new ApiError("CONFLICT");
        return saved;
      });
      return ok(ctx, result, { status: 201 });
    }),
    review: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const input = await parseJson(request, PlacementReview);
      const result = await db().transaction(async (tx) => {
        const row = await lock(tx, id, actor);
        const now = clock();
        if (row.status !== "ended" || !row.endedAt || now.getTime() - row.endedAt.getTime() >= reviewWindowMs) {
          throw new ApiError("CONFLICT");
        }
        const subjectUserId = row.caregiverId === actor ? row.requesterId : row.caregiverId;
        const [saved] = await tx.insert(placementReviews).values({
          placementId: id, authorId: actor, subjectUserId, ...input,
        }).onConflictDoNothing({ target: [placementReviews.placementId, placementReviews.authorId] })
          .returning({ id: placementReviews.id });
        if (!saved) throw new ApiError("CONFLICT");
        const [counterpart] = await tx.select({ id: placementReviews.id }).from(placementReviews).where(and(
          eq(placementReviews.placementId, id), eq(placementReviews.authorId, subjectUserId),
          eq(placementReviews.subjectUserId, actor),
        ));
        if (counterpart) await tx.update(placementReviews).set({ status: "published", publishedAt: now })
          .where(and(eq(placementReviews.placementId, id), eq(placementReviews.status, "pending")));
        return { id: saved.id, status: counterpart ? "published" : "pending" };
      });
      return ok(ctx, result, { status: 201 });
    }),
    end: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const input = await parseJson(request, PlacementEnd);
      const result = await db().transaction(async (tx) => {
        const row = await lock(tx, id, actor);
        if (row.version !== input.version || row.status !== "in_care") throw new ApiError("CONFLICT");
        const other = row.requesterId === actor ? row.caregiverId : row.requesterId;
        const [counterpart] = await endConfirmations(tx, id, [other]);
        const destinationId = input.destinationId?.toLowerCase();
        const matching = counterpart?.outcome === input.outcome &&
          (input.outcome !== "transferred" || counterpart.destinationId === destinationId);
        if (input.outcome === "transferred") {
          const [destination] = row.kind === "foster"
            ? await transferDestinations(tx, row, localDate.format(clock()), destinationId).for("update") : [];
          if (!destination || await hasOwnershipDispute(tx, await lockPlacedCats(tx, id))) {
            throw new ApiError("CONFLICT", { message: "انتقال به خانهٔ موقت پذیرفته‌شده برای همان گربه‌ها نیاز دارد و ادعای مالکیت باید تعیین تکلیف شده باشد." });
          }
        }
        if (input.outcome === "adopted") {
          const catIds = await lockPlacedCats(tx, id);
          if (await hasOwnershipDispute(tx, catIds)) {
            throw new ApiError("CONFLICT", { message: "تا تعیین تکلیف ادعای مالکیت، ثبت پایان نگهداری با واگذاری دائم ممکن نیست." });
          }
          const adopted = await tx.selectDistinct({ id: adoptionListings.catId }).from(adoptionApplications)
            .innerJoin(adoptionListings, eq(adoptionApplications.listingId, adoptionListings.id)).where(and(
              inArray(adoptionListings.catId, catIds), eq(adoptionApplications.status, "accepted"), eq(adoptionListings.kind, "permanent"),
            ));
          if (!catIds.length || adopted.length !== catIds.length) {
            throw new ApiError("CONFLICT", { message: "برای ثبت پایان با واگذاری دائم، ابتدا درخواست سرپرستی دائم همهٔ گربه‌های این نگهداری باید پذیرفته شود." });
          }
        }
        const version = row.version + 1;
        await tx.insert(auditLogs).values({ actorId: actor, action: "placement.end_confirmed", resourceKind: "placement",
          resourceId: id, requestId: ctx.requestId, changes: { version, outcome: input.outcome,
            ...(destinationId ? { destinationId } : {}), ...(input.reason ? { reason: input.reason } : {}) } });
        await tx.update(placements).set(matching ? { status: "ended", endOutcome: input.outcome, endedAt: clock(), version } : { version })
          .where(eq(placements.id, id));
        if (matching) await tx.update(placementCats).set({ active: false }).where(eq(placementCats.placementId, id));
        return { id, status: matching ? "ended" : "in_care", version, awaitingOtherParty: !matching };
      });
      return ok(ctx, result);
    }),
  };
}

export async function publishDuePlacementReviews(db: Db, now: Date) {
  const cutoff = new Date(now.getTime() - reviewWindowMs);
  await db.update(placementReviews).set({ status: "published", publishedAt: now }).where(and(
    eq(placementReviews.status, "pending"),
    sql`exists (select 1 from ${placements} where ${placements.id} = ${placementReviews.placementId}
      and ${placements.status} = 'ended' and ${placements.endedAt} <= ${cutoff.toISOString()}::timestamptz)`,
  ));
}

export const placementCareHandlers = createPlacementCareHandlers(getDb, (request) => authHandlers().requireSession(request), () => new Date());
