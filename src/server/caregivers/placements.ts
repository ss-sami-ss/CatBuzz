import { availableFor } from "./availability";
import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { Uuid, Version } from "@/shared/contracts/common";
import { CreatePlacementRequest, PlacementDecisionRequest } from "@/shared/contracts/placements";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, caregiverProfiles, cats, contactGrants, idempotencyKeys, ownershipClaims, placementCats, placementRequestCats, placementRequests, placements, users } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, withApi } from "../http/respond";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Request = typeof placementRequests.$inferSelect;
type Profile = typeof caregiverProfiles.$inferSelect;
const today = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Tehran" });

async function lockedProfile(tx: Tx, id: string) {
  const [profile] = await tx.select().from(caregiverProfiles).where(eq(caregiverProfiles.id, id)).for("update");
  if (!profile) throw new ApiError("NOT_FOUND");
  return profile;
}

async function checkDates(tx: Tx, profile: Profile, input: Pick<Request, "fromDate" | "toDate" | "kind" | "mode">, count: number) {
  const { fromDate: from, toDate: to, kind, mode } = input;
  if (profile.status !== "published" || !profile.serviceKinds.includes(kind) || !profile.modes.includes(mode)) throw new ApiError("CONFLICT");
  const [person] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, profile.userId), eq(users.status, "active")));
  if (!person) throw new ApiError("CONFLICT");
  const [validation] = await tx.execute<{ available: boolean; reserved: number }>(sql`
    select ${availableFor(profile.id, from, to)} as available,
    coalesce((
      select max(occupied.total)::int from (
        select day, count(pc.cat_id) as total
        from generate_series(${from}::date::timestamp, (${to}::date - 1)::timestamp, '1 day') as day
        left join placements p on p.caregiver_id = ${profile.userId}::uuid and p.status in ('accepted', 'in_care')
          and p.from_date <= day::date and p.to_date > day::date
        left join placement_cats pc on pc.placement_id = p.id and pc.active
        group by day
      ) occupied
    ), 0) as reserved
  `);
  if (!validation?.available || validation.reserved + count > profile.capacity) throw new ApiError("CONFLICT");
}

async function checkCats(tx: Tx, ids: string[], actor: string, kind: Request["kind"]) {
  const rows = await tx.select().from(cats).where(and(inArray(cats.id, ids), isNull(cats.archivedAt), eq(cats.lifecycle, "active")))
    .orderBy(cats.id).for("update");
  if (rows.length !== ids.length || rows.some((cat) => kind === "sitting"
    ? cat.custody !== "owned" || cat.ownerUserId !== actor
    : cat.custody !== "street" || cat.createdBy !== actor)) throw new ApiError("NOT_FOUND");
}

export function createPlacementHandlers(db: () => Db, session: (request: globalThis.Request) => Promise<SessionUser>, clock: () => Date) {
  async function active(request: globalThis.Request) {
    const actor = await session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    ownStays: withApi(async (request, ctx) => {
      const actor = await active(request);
      const rows = await db().select({
        id: placements.id, kind: placements.kind, fromDate: placements.fromDate, toDate: placements.toDate,
        status: placements.status, role: sql<"caregiver" | "requester">`case when ${placements.caregiverId} = ${actor}::uuid then 'caregiver' else 'requester' end`,
        catNames: sql<string[]>`coalesce((select json_agg(c.current_name order by c.id)
          from placement_cats pc join cats c on c.id = pc.cat_id
          where pc.placement_id = ${placements.id} and c.current_name is not null), '[]'::json)`,
      }).from(placements).where(or(eq(placements.requesterId, actor), eq(placements.caregiverId, actor)))
        .orderBy(sql`case when ${placements.status} in ('accepted', 'in_care') then 0 else 1 end`,
          desc(placements.fromDate), desc(placements.id)).limit(50);
      return ok(ctx, rows);
    }),
    eligibleCats: withApi(async (request, ctx) => {
      const actor = await active(request);
      const entries = await db().select({ id: cats.id, name: cats.currentName, custody: cats.custody })
        .from(cats).where(and(isNull(cats.archivedAt), eq(cats.lifecycle, "active"),
          or(and(eq(cats.custody, "owned"), eq(cats.ownerUserId, actor)), and(eq(cats.custody, "street"), eq(cats.createdBy, actor))),
        )).orderBy(desc(cats.createdAt), desc(cats.id)).limit(100);
      return ok(ctx, entries);
    }),
    list: withApi(async (request, ctx) => {
      const actor = await active(request);
      const rows = await db().select({
        id: placementRequests.id, kind: placementRequests.kind, mode: placementRequests.mode,
        fromDate: placementRequests.fromDate, toDate: placementRequests.toDate, status: placementRequests.status,
        version: placementRequests.version, placementId: placements.id,
        canDecide: sql<boolean>`${caregiverProfiles.userId} = ${actor}::uuid and ${placementRequests.status} = 'pending'`,
      }).from(placementRequests).innerJoin(caregiverProfiles, eq(caregiverProfiles.id, placementRequests.caregiverProfileId))
        .leftJoin(placements, eq(placements.requestId, placementRequests.id))
        .where(or(eq(placementRequests.requesterId, actor), eq(caregiverProfiles.userId, actor)))
        .orderBy(desc(placementRequests.createdAt), desc(placementRequests.id)).limit(50);
      return ok(ctx, rows);
    }),
    request: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, CreatePlacementRequest);
      const ids = [...new Set(input.catIds.map((id) => id.toLowerCase()))].sort();
      const key = request.headers.get("idempotency-key");
      if (!key || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw new ApiError("BAD_REQUEST");
      if (ids.length !== input.catIds.length ||
        Date.parse(input.to) - Date.parse(input.from) > 366 * 86_400_000) throw new ApiError("VALIDATION_FAILED");
      const result = await db().transaction(async (tx) => {
        await tx.select({ id: users.id }).from(users).where(eq(users.id, actor)).for("no key update");
        const [existing] = await tx.select().from(placementRequests).where(and(
          eq(placementRequests.requesterId, actor), eq(placementRequests.idempotencyKey, key),
        ));
        if (existing) {
          const previous = await tx.select({ id: placementRequestCats.catId }).from(placementRequestCats)
            .where(eq(placementRequestCats.requestId, existing.id)).orderBy(placementRequestCats.catId);
          if (existing.caregiverProfileId !== input.caregiverId.toLowerCase() || existing.kind !== input.kind ||
            existing.mode !== input.mode || existing.fromDate !== input.from || existing.toDate !== input.to ||
            existing.note !== (input.note ?? null) || previous.map(({ id }) => id).join(",") !== ids.join(",")) {
            throw new ApiError("IDEMPOTENCY_KEY_REUSED");
          }
          return existing;
        }
        if (input.from < today.format(clock())) throw new ApiError("VALIDATION_FAILED");
        const profile = await lockedProfile(tx, input.caregiverId);
        if (profile.userId === actor) throw new ApiError("FORBIDDEN");
        await checkCats(tx, ids, actor, input.kind);
        await checkDates(tx, profile, { ...input, fromDate: input.from, toDate: input.to }, ids.length);
        const [created] = await tx.insert(placementRequests).values({
          requesterId: actor, caregiverProfileId: profile.id, kind: input.kind, mode: input.mode,
          fromDate: input.from, toDate: input.to, note: input.note, idempotencyKey: key,
          respondBy: sql`((${input.from}::date + case when ${input.from}::date = ${today.format(clock())}::date then 1 else 0 end)::timestamp at time zone 'Asia/Tehran')`,
        }).returning();
        await tx.insert(placementRequestCats).values(ids.map((catId) => ({ requestId: created!.id, catId })));
        return created!;
      });
      return ok(ctx, { id: result.id, status: result.status, version: result.version }, { status: 201 });
    }),
    cancel: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const input = await parseJson(request, z.strictObject({ version: Version, reason: z.string().trim().min(2).max(500) }));
      const result = await db().transaction(async (tx) => {
        const [row] = await tx.select().from(placementRequests).where(eq(placementRequests.id, id.data)).for("update");
        if (!row) throw new ApiError("NOT_FOUND");
        const profile = await lockedProfile(tx, row.caregiverProfileId);
        if (row.requesterId !== actor && profile.userId !== actor) throw new ApiError("NOT_FOUND");
        if (row.status === "cancelled" && row.version === input.version + 1) return { id: row.id, status: row.status, version: row.version };
        if (row.version !== input.version || !["pending", "accepted"].includes(row.status)) throw new ApiError("CONFLICT");
        if (row.status === "accepted") {
          const [stay] = await tx.select().from(placements).where(eq(placements.requestId, row.id)).for("update");
          if (!stay || stay.status !== "accepted" || stay.caregiverHandoverAt || stay.requesterHandoverAt) throw new ApiError("CONFLICT");
          await tx.update(placements).set({ status: "cancelled", version: stay.version + 1 }).where(eq(placements.id, stay.id));
          await tx.update(placementCats).set({ active: false }).where(eq(placementCats.placementId, stay.id));
          await tx.update(contactGrants).set({ revokedAt: clock(), addressPrivate: null }).where(and(eq(contactGrants.resourceKind, "placement"),
            eq(contactGrants.resourceId, stay.id), isNull(contactGrants.revokedAt)));
        }
        await tx.update(placementRequests).set({ status: "cancelled", version: row.version + 1, declineReasonPrivate: input.reason })
          .where(eq(placementRequests.id, row.id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "placement.request_cancelled", resourceKind: "placement_request",
          resourceId: row.id, requestId: ctx.requestId, changes: {} });
        return { id: row.id, status: "cancelled", version: row.version + 1 };
      });
      return ok(ctx, result);
    }),
    decide: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const input = await parseJson(request, PlacementDecisionRequest);
      const key = request.headers.get("idempotency-key");
      if (!key || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw new ApiError("BAD_REQUEST");
      const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      const endpoint = "/placement-requests/" + id.data.toLowerCase() + "/decision";
      const data = await db().transaction(async (tx) => {
        const [row] = await tx.select().from(placementRequests).where(eq(placementRequests.id, id.data)).for("update");
        if (!row) throw new ApiError("NOT_FOUND");
        const profile = await lockedProfile(tx, row.caregiverProfileId);
        if (profile.userId !== actor) throw new ApiError("NOT_FOUND");
        const now = clock();
        const scope = and(eq(idempotencyKeys.actorId, actor), eq(idempotencyKeys.endpoint, endpoint), eq(idempotencyKeys.key, key));
        const [prior] = await tx.select().from(idempotencyKeys).where(scope);
        if (prior && prior.expiresAt > now) {
          if (prior.requestHash !== hash) throw new ApiError("IDEMPOTENCY_KEY_REUSED");
          return prior.responseBody;
        }
        if (prior) await tx.delete(idempotencyKeys).where(scope);
        const receipt = async (data: { id: string; status: string; version: number; placementId?: string }) => {
          await tx.insert(idempotencyKeys).values({ actorId: actor, endpoint, key, requestHash: hash,
            responseStatus: 200, responseBody: data, expiresAt: new Date(now.getTime() + 86_400_000) });
          return data;
        };
        if (row.version !== input.version || row.status !== "pending") throw new ApiError("CONFLICT");
        if (input.decision === "decline") {
          await tx.update(placementRequests).set({ status: "declined", version: row.version + 1, declineReasonPrivate: input.declineReason })
            .where(eq(placementRequests.id, row.id));
          return receipt({ id: row.id, status: "declined", version: row.version + 1 });
        }
        if (row.fromDate < today.format(clock()) || (row.respondBy && row.respondBy <= clock())) throw new ApiError("CONFLICT");
        const catsInRequest = await tx.select({ id: placementRequestCats.catId }).from(placementRequestCats)
          .where(eq(placementRequestCats.requestId, row.id)).orderBy(placementRequestCats.catId);
        const ids = catsInRequest.map(({ id }) => id);
        if (!ids.length) throw new ApiError("CONFLICT");
        await checkCats(tx, ids, row.requesterId, row.kind);
        await checkDates(tx, profile, row, ids.length);
        const [claim] = await tx.select({ id: ownershipClaims.id }).from(ownershipClaims).where(and(
          inArray(ownershipClaims.catId, ids), inArray(ownershipClaims.status, ["open", "reviewing", "approved"]),
        )).limit(1);
        const period = `[${row.fromDate},${row.toDate})`;
        const [overlap] = await tx.select({ id: placementCats.catId }).from(placementCats).where(and(
          inArray(placementCats.catId, ids), eq(placementCats.active, true), sql`${placementCats.period} && ${period}::daterange`,
        )).limit(1);
        if (claim || overlap) throw new ApiError("CONFLICT");
        const [placement] = await tx.insert(placements).values({
          kind: row.kind, mode: row.mode, requestId: row.id, caregiverId: actor, requesterId: row.requesterId,
          fromDate: row.fromDate, toDate: row.toDate,
        }).returning({ id: placements.id });
        await tx.insert(placementCats).values(ids.map((catId) => ({ placementId: placement!.id, catId, period })));
        await tx.update(placementRequests).set({ status: "accepted", version: row.version + 1 }).where(eq(placementRequests.id, row.id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "placement.accepted", resourceKind: "placement",
          resourceId: placement!.id, requestId: ctx.requestId, changes: { requestId: row.id } });
        return receipt({ id: row.id, placementId: placement!.id, status: "accepted", version: row.version + 1 });
      });
      return ok(ctx, data);
    }),
  };
}

export async function expirePlacementRequests(db: Db, now: Date) {
  await db.update(placementRequests).set({ status: "expired", version: sql`${placementRequests.version} + 1` })
    .where(and(eq(placementRequests.status, "pending"), sql`
      coalesce(${placementRequests.respondBy}, (${placementRequests.fromDate}::timestamp at time zone 'Asia/Tehran'))
        <= ${now.toISOString()}::timestamptz
    `));
}

export const placementHandlers = createPlacementHandlers(getDb, (request) => authHandlers().requireSession(request), () => new Date());
