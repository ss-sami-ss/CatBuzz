import { createHash } from "node:crypto";
import { and, asc, desc, eq, exists, gte, isNull, lt, ne, or, sql, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { Uuid, Version } from "@/shared/contracts/common";
import { OccurrenceQuery, OccurrenceUpdate, PlacementMedicationInput, ReplaceSchedule, ScheduleInput } from "@/shared/contracts/schedules";
import { requireVet, vetAssignment } from "../care/handlers";
import { requireProfessionalCredential } from "../auth/access-policy";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { assignments, cats, colonies, healthRecords, idempotencyKeys, missions, occurrences, placementCats, placements, schedules, users } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, parseQuery, withApi } from "../http/respond";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Schedule = typeof schedules.$inferSelect;
type Series = Pick<z.infer<typeof ScheduleInput>, "title" | "timezone" | "recurrence" | "localTime" | "startDate" | "endDate">;
type Target = Pick<z.infer<typeof ScheduleInput>, "targetKind" | "targetId">;
const dayMs = 86_400_000;
const medicationKind = "placement_medication";
const tehranDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" });
const medicationCompletion = z.strictObject({ version: Version });

async function activeFoster(tx: Tx, id: string, now: Date) {
  const [stay] = await tx.select().from(placements).where(eq(placements.id, id)).for("update");
  const day = tehranDay.format(now);
  if (!stay || stay.kind !== "foster" || stay.status !== "in_care" || day < stay.fromDate ||
    (stay.toDate !== null && day >= stay.toDate)) throw new ApiError("NOT_FOUND");
  return stay;
}

function currentInstruction(placementId: string | SQLWrapper, requesterId: string | SQLWrapper, instruction: SQLWrapper = schedules.instructionId) {
  return sql`exists (
    select 1 from health_records h
    join placement_cats pc on pc.cat_id = h.cat_id
    join cats c on c.id = h.cat_id
    where h.id = ${instruction} and pc.placement_id = ${placementId}::uuid and pc.active
      and c.created_by = ${requesterId}::uuid and c.custody = 'street' and c.lifecycle = 'active' and c.archived_at is null
      and h.category = 'care_instruction' and h.source = 'vet' and h.visibility = 'private'
      and not exists (select 1 from health_records revision where revision.amends_record_id = h.id
        and revision.category = 'care_instruction' and revision.source = 'vet')
  )`;
}

function routeId(id: string) {
  const parsed = Uuid.safeParse(id);
  if (!parsed.success) throw new ApiError("NOT_FOUND");
  return parsed.data;
}

async function targetAllowed(tx: Tx, target: Target, actor: string) {
  const id = target.targetId;
  const [targetRow] = target.targetKind === "cat"
    ? await tx.select({ id: cats.id }).from(cats).where(and(eq(cats.id, id), isNull(cats.archivedAt),
      eq(cats.lifecycle, "active"), or(eq(cats.custody, "street"), eq(cats.ownerUserId, actor))))
    : target.targetKind === "colony"
      ? await tx.select({ id: colonies.id }).from(colonies).where(and(eq(colonies.id, id), isNull(colonies.archivedAt)))
      : await tx.select({ id: missions.id }).from(missions).where(and(eq(missions.id, id),
        or(eq(missions.createdBy, actor), sql`exists (
          select 1 from ${assignments}
          where ${assignments.missionId} = ${missions.id} and ${assignments.userId} = ${actor}::uuid
            and ${assignments.status} = 'accepted' and ${assignments.endedAt} is null
        )`)));
  if (!targetRow) throw new ApiError("NOT_FOUND");
}

async function makeSeries(tx: Tx, actor: string, target: Pick<Schedule, "targetKind" | "targetId"> & { instructionId?: string },
  input: Series, from: Date, assigneeId = actor) {
  const { startDate, recurrence, localTime, timezone, title } = input;
  const endDate = input.endDate ?? startDate;
  const days = (Date.parse(endDate) - Date.parse(startDate)) / dayMs;
  if (startDate < "1900-01-01" || days < 0 || days > 365 || (recurrence === "once" && days !== 0) ||
    (recurrence !== "once" && !input.endDate)) {
    throw new ApiError("VALIDATION_FAILED", { fieldErrors: { endDate: ["برای برنامهٔ تکراری تاریخ پایان را حداکثر تا یک سال انتخاب کنید."] } });
  }
  const step = recurrence === "weekly" ? "7 days" : "1 day";
  // Enumerate calendar days before converting each local wall time into an instant.
  const timestamps = await tx.execute<{ scheduled_at: string }>(sql`
    select to_char(((day::date + ${localTime}::time) at time zone ${timezone}) at time zone 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS"Z"') as scheduled_at
    from generate_series(${startDate}::date::timestamp, ${endDate}::date::timestamp, ${step}::interval) as day
    order by day
  `);
  const dates = Array.from(timestamps, ({ scheduled_at }) => new Date(scheduled_at));
  if (!dates.length || dates[0]! < from) {
    throw new ApiError("VALIDATION_FAILED", { fieldErrors: { startDate: ["نخستین نوبت باید بعد از زمان آغاز باشد."] } });
  }
  const [schedule] = await tx.insert(schedules).values({
    ...target, ownerId: actor, title, timezone, localTime, recurrence, startsOn: dates[0]!, endsOn: dates.at(-1)!,
  }).returning();
  const rows = await tx.insert(occurrences).values(dates.map((scheduledAt) => ({
    scheduleId: schedule!.id, scheduledAt, assigneeId,
  }))).returning();
  return { schedule: schedule!, occurrences: rows };
}

async function lockedSchedule(tx: Tx, id: string, actor: string) {
  const [schedule] = await tx.select().from(schedules).where(and(eq(schedules.id, id), eq(schedules.ownerId, actor),
    ne(schedules.targetKind, medicationKind))).for("update");
  if (!schedule) throw new ApiError("NOT_FOUND");
  return schedule;
}

function allowedTarget(schedule: Schedule): Target {
  const targetKind = schedule.targetKind;
  if (targetKind !== "cat" && targetKind !== "colony" && targetKind !== "mission") throw new ApiError("VALIDATION_FAILED");
  return { targetKind, targetId: schedule.targetId };
}

export function createScheduleHandlers(db: () => Db, session: (request: Request) => Promise<SessionUser>, now: () => Date) {
  async function active(request: Request) {
    const account = await session(request);
    if (account.status !== "active") throw new ApiError("FORBIDDEN");
    return account.userId;
  }

  return {
    medicationOptions: withApi(async (request, ctx) => {
      const actor = await active(request);
      const current = now();
      const day = tehranDay.format(current);
      const database = db();
      await requireProfessionalCredential(database, actor, "veterinarian", current);
      const rows = await database.select({
        placementId: placements.id, instructionId: healthRecords.id, catName: cats.currentName,
        note: sql<string>`${healthRecords.details}->>'note'`, fromDate: placements.fromDate, toDate: placements.toDate,
      }).from(healthRecords).innerJoin(cats, eq(cats.id, healthRecords.catId))
        .innerJoin(placementCats, eq(placementCats.catId, cats.id))
        .innerJoin(placements, eq(placements.id, placementCats.placementId))
        .where(and(eq(healthRecords.authorId, actor), eq(placements.kind, "foster"), eq(placements.status, "in_care"),
          sql`${placements.fromDate} <= ${day}::date and (${placements.toDate} is null or ${placements.toDate} > ${day}::date)`,
          currentInstruction(placements.id, placements.requesterId, healthRecords.id),
          exists(vetAssignment(database, actor, cats.id)), sql`jsonb_typeof(${healthRecords.details}->'note') = 'string'`,
        )).orderBy(desc(healthRecords.occurredAt), desc(healthRecords.id), asc(placements.id)).limit(100);
      return ok(ctx, rows);
    }),
    medicationCreate: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = routeId(ctx.params.id);
      const input = await parseJson(request, PlacementMedicationInput);
      const key = request.headers.get("idempotency-key");
      if (!key || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw new ApiError("BAD_REQUEST");
      const endpoint = `/placements/${id}/medication`;
      const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      const data = await db().transaction(async (tx) => {
        const current = now();
        const stay = await activeFoster(tx, id, current);
        const [record] = await tx.select({ catId: healthRecords.catId }).from(healthRecords).where(and(
          eq(healthRecords.id, input.instructionId), eq(healthRecords.authorId, actor),
          currentInstruction(id, stay.requesterId, healthRecords.id),
        ));
        if (!record) throw new ApiError("NOT_FOUND");
        await requireVet(tx, actor, record.catId, current);
        if (input.startDate < stay.fromDate || (stay.toDate && (input.endDate ?? input.startDate) >= stay.toDate)) {
          throw new ApiError("VALIDATION_FAILED");
        }
        const scope = and(eq(idempotencyKeys.actorId, actor), eq(idempotencyKeys.endpoint, endpoint), eq(idempotencyKeys.key, key));
        const [prior] = await tx.select().from(idempotencyKeys).where(scope);
        if (prior && prior.expiresAt > current) {
          if (prior.requestHash !== requestHash) throw new ApiError("IDEMPOTENCY_KEY_REUSED");
          return prior.responseBody;
        }
        if (prior) await tx.delete(idempotencyKeys).where(scope);
        const { schedule } = await makeSeries(tx, actor, { targetKind: medicationKind, targetId: id, instructionId: input.instructionId },
          { ...input, title: "نوبت دارو", timezone: "Asia/Tehran" }, current, stay.caregiverId);
        const [duplicate] = await tx.select({ id: occurrences.id }).from(occurrences)
          .innerJoin(schedules, eq(schedules.id, occurrences.scheduleId)).where(and(
            eq(schedules.targetKind, medicationKind), eq(schedules.targetId, id), eq(schedules.instructionId, input.instructionId),
            ne(schedules.id, schedule.id),
            sql`exists (select 1 from occurrences new_slot where new_slot.schedule_id = ${schedule.id}::uuid
              and new_slot.scheduled_at = ${occurrences.scheduledAt})`,
          )).limit(1);
        if (duplicate) throw new ApiError("CONFLICT");
        const receipt = { id: schedule.id };
        await tx.insert(idempotencyKeys).values({
          actorId: actor, endpoint, key, requestHash, responseStatus: 201, responseBody: receipt,
          expiresAt: new Date(current.getTime() + dayMs),
        });
        return receipt;
      });
      return ok(ctx, data, { status: 201 });
    }),
    medicationList: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = routeId(ctx.params.id);
      const rows = await db().transaction(async (tx) => {
        const stay = await activeFoster(tx, id, now());
        if (actor !== stay.caregiverId && actor !== stay.requesterId) throw new ApiError("NOT_FOUND");
        return tx.select({
          id: occurrences.id, instructionId: schedules.instructionId, scheduledAt: occurrences.scheduledAt,
          completedAt: occurrences.completedAt, status: occurrences.status, version: occurrences.version,
        }).from(occurrences).innerJoin(schedules, eq(schedules.id, occurrences.scheduleId)).where(and(
          eq(schedules.targetKind, medicationKind), eq(schedules.targetId, id), currentInstruction(id, stay.requesterId),
        )).orderBy(asc(occurrences.scheduledAt), asc(occurrences.id)).limit(500);
      });
      return ok(ctx, rows);
    }),
    medicationComplete: withApi<{ id: string; occurrenceId: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = routeId(ctx.params.id);
      const occurrenceId = routeId(ctx.params.occurrenceId);
      const { version } = await parseJson(request, medicationCompletion);
      const result = await db().transaction(async (tx) => {
        const current = now();
        const stay = await activeFoster(tx, id, current);
        if (actor !== stay.caregiverId) throw new ApiError("NOT_FOUND");
        const [row] = await tx.select({ status: occurrences.status, scheduledAt: occurrences.scheduledAt,
          completedAt: occurrences.completedAt, version: occurrences.version }).from(occurrences)
          .innerJoin(schedules, eq(schedules.id, occurrences.scheduleId)).where(and(
            eq(occurrences.id, occurrenceId), eq(occurrences.assigneeId, actor), eq(schedules.targetKind, medicationKind),
            eq(schedules.targetId, id), currentInstruction(id, stay.requesterId),
          )).for("update", { of: occurrences });
        if (!row) throw new ApiError("NOT_FOUND");
        if (row.status === "done" && row.version === version + 1) return { id: occurrenceId, status: row.status, completedAt: row.completedAt, version: row.version };
        if (row.status !== "scheduled" || row.version !== version) throw new ApiError("CONFLICT");
        if (row.scheduledAt > current) throw new ApiError("VALIDATION_FAILED");
        await tx.update(occurrences).set({ status: "done", completedAt: current, version: version + 1 }).where(eq(occurrences.id, occurrenceId));
        return { id: occurrenceId, status: "done", completedAt: current, version: version + 1 };
      });
      return ok(ctx, result);
    }),
    list: withApi(async (request, ctx) => {
      const actor = await active(request);
      const rows = await db().select().from(schedules).where(and(eq(schedules.ownerId, actor), ne(schedules.targetKind, medicationKind)))
        .orderBy(desc(schedules.createdAt), desc(schedules.id)).limit(100);
      return ok(ctx, rows);
    }),
    create: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, ScheduleInput);
      const target = { targetId: input.targetId, targetKind: input.targetKind };
      const key = request.headers.get("idempotency-key");
      if (!key || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw new ApiError("BAD_REQUEST");
      const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      const current = now();
      const endpoint = "/schedules";
      const data = await db().transaction(async (tx) => {
        await tx.select({ id: users.id }).from(users).where(eq(users.id, actor)).for("no key update");
        const scope = and(eq(idempotencyKeys.actorId, actor), eq(idempotencyKeys.endpoint, endpoint), eq(idempotencyKeys.key, key));
        const [prior] = await tx.select().from(idempotencyKeys).where(scope);
        if (prior && prior.expiresAt > current) {
          if (prior.requestHash !== requestHash) throw new ApiError("IDEMPOTENCY_KEY_REUSED");
          return prior.responseBody;
        }
        if (prior) await tx.delete(idempotencyKeys).where(scope);
        await targetAllowed(tx, target, actor);
        const data = await makeSeries(tx, actor, target, input, current);
        await tx.insert(idempotencyKeys).values({
          actorId: actor, endpoint, key, requestHash, responseStatus: 201, responseBody: data,
          expiresAt: new Date(current.getTime() + dayMs),
        });
        return data;
      });
      return ok(ctx, data, { status: 201 });
    }),
    replace: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = routeId(ctx.params.id);
      const input = await parseJson(request, ReplaceSchedule);
      const from = new Date(input.from);
      if (from < now()) throw new ApiError("VALIDATION_FAILED");
      const data = await db().transaction(async (tx) => {
        const schedule = await lockedSchedule(tx, id, actor);
        // A superseded series retains its history. Further future edits use the replacement ID.
        if (schedule.version !== 0 || schedule.version !== input.version || from < schedule.startsOn || (schedule.endsOn && from > schedule.endsOn)) throw new ApiError("CONFLICT");
        const target = allowedTarget(schedule);
        await targetAllowed(tx, target, actor);
        const replacement = await makeSeries(tx, actor, target, input, from);
        await tx.update(occurrences).set({ status: "cancelled", version: sql`${occurrences.version} + 1` }).where(and(
          eq(occurrences.scheduleId, id), gte(occurrences.scheduledAt, from), eq(occurrences.status, "scheduled"),
        ));
        await tx.update(schedules).set({ endsOn: new Date(from.getTime() - 1), version: schedule.version + 1 })
          .where(eq(schedules.id, id));
        return replacement;
      });
      return ok(ctx, data);
    }),
    occurrences: withApi(async (request, ctx) => {
      const actor = await active(request);
      const range = parseQuery(request, OccurrenceQuery);
      const from = new Date(range.from);
      const to = new Date(range.to);
      if (to <= from || to.getTime() - from.getTime() > 31 * dayMs) throw new ApiError("VALIDATION_FAILED");
      const rows = await db().select({
        id: occurrences.id, scheduleId: schedules.id, title: schedules.title, timezone: schedules.timezone,
        scheduledAt: occurrences.scheduledAt, status: occurrences.status, assigneeId: occurrences.assigneeId,
        completedAt: occurrences.completedAt, version: occurrences.version,
        canComplete: sql<boolean>`${schedules.ownerId} = ${actor}::uuid`,
      }).from(occurrences).innerJoin(schedules, eq(schedules.id, occurrences.scheduleId)).where(and(
        ne(schedules.targetKind, medicationKind),
        or(eq(schedules.ownerId, actor), eq(occurrences.assigneeId, actor)),
        gte(occurrences.scheduledAt, from), lt(occurrences.scheduledAt, to),
      )).orderBy(asc(occurrences.scheduledAt), asc(occurrences.id)).limit(500);
      return ok(ctx, rows);
    }),
    update: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = routeId(ctx.params.id);
      const input = await parseJson(request, OccurrenceUpdate);
      const data = await db().transaction(async (tx) => {
        const [candidate] = await tx.select({ scheduleId: occurrences.scheduleId }).from(occurrences).where(eq(occurrences.id, id));
        if (!candidate) throw new ApiError("NOT_FOUND");
        const schedule = await lockedSchedule(tx, candidate.scheduleId, actor);
        const [row] = await tx.select().from(occurrences).where(eq(occurrences.id, id)).for("update");
        if (!row || row.version !== input.version || row.status !== "scheduled") throw new ApiError("CONFLICT");
        const assigneeId = input.assigneeId === undefined ? row.assigneeId : input.assigneeId;
        if (assigneeId && assigneeId !== actor) {
          if (schedule.targetKind !== "mission") throw new ApiError("FORBIDDEN");
          const [assignment] = await tx.select({ id: assignments.id }).from(assignments).where(and(
            eq(assignments.missionId, schedule.targetId), eq(assignments.userId, assigneeId),
            eq(assignments.status, "accepted"), isNull(assignments.endedAt),
          )).for("share");
          if (!assignment) throw new ApiError("FORBIDDEN");
        }
        const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : row.scheduledAt;
        const status = input.status ?? row.status;
        const current = now();
        if ((input.scheduledAt && (scheduledAt < current || status !== "scheduled")) ||
          (status === "done" && scheduledAt > current)) throw new ApiError("VALIDATION_FAILED");
        if (input.scheduledAt && schedule.version > 0 && schedule.endsOn && scheduledAt > schedule.endsOn) throw new ApiError("CONFLICT");
        if (input.scheduledAt) {
          const [duplicate] = await tx.select({ id: occurrences.id }).from(occurrences)
            .where(and(eq(occurrences.scheduleId, schedule.id), ne(occurrences.id, id), eq(occurrences.scheduledAt, scheduledAt)));
          if (duplicate) throw new ApiError("CONFLICT");
        }
        const [updated] = await tx.update(occurrences).set({
          assigneeId, scheduledAt, status, version: row.version + 1, completedAt: status === "done" ? current : null,
        }).where(eq(occurrences.id, id)).returning();
        return updated!;
      });
      return ok(ctx, data);
    }),
  };
}

export const scheduleHandlers = createScheduleHandlers(getDb, (request) => authHandlers().requireSession(request), () => new Date());
