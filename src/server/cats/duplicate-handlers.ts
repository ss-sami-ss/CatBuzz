import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { Uuid } from "@/shared/contracts/common";
import { MergeDecision, MergeRequest } from "@/shared/contracts/duplicates";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, cats, expenses, fundraisers, moderationReports, sightings } from "../db/schema";
import { serverEnv } from "../env";
import { ApiError } from "../http/api-error";
import { ok, parseJson, withApi } from "../http/respond";

type Params = { id: string };
const visible = and(eq(cats.custody, "street"), eq(cats.lifecycle, "active"), isNull(cats.archivedAt));
const category = (id: string) => "duplicate_cat:" + id;

function idFrom(params: Params) {
  const id = Uuid.safeParse(params.id);
  if (!id.success) throw new ApiError("NOT_FOUND");
  return id.data;
}

function neighborCells(cell: string | null) {
  const matched = /^g(0\.01|0\.05|0\.1):(-?\d{1,5}):(-?\d{1,5})$/.exec(cell ?? "");
  if (!matched) return [];
  const [, size, x, y] = matched;
  return [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) =>
    "g" + size + ":" + (Number(x) + dx) + ":" + (Number(y) + dy)));
}

export function createDuplicateHandlers(db: () => Db, session: (request: Request) => Promise<SessionUser>,
  reviewer: (id: string) => boolean = (id) => serverEnv().TRIAGE_REVIEWER_IDS.has(id)) {
  return {
    similar: withApi<Params>(async (_request, ctx) => {
      const id = idFrom(ctx.params);
      const [source] = await db().select({ cell: cats.publicCellId }).from(cats).where(and(visible, eq(cats.id, id)));
      if (!source) throw new ApiError("NOT_FOUND");
      const cells = neighborCells(source.cell);
      if (!cells.length) return ok(ctx, []);
      const matches = await db().select({ id: cats.id, name: cats.currentName, areaLabel: cats.publicAreaLabel }).from(cats)
        .where(and(visible, inArray(cats.publicCellId, cells), sql`${cats.id} <> ${id}::uuid`))
        .orderBy(cats.id).limit(20);
      return ok(ctx, matches);
    }),
    reviewQueue: withApi(async (request, ctx) => {
      const actor = await session(request);
      if (actor.status !== "active" || !reviewer(actor.userId)) throw new ApiError("FORBIDDEN");
      const reports = await db().select({
        id: moderationReports.id, catId: moderationReports.targetId,
        category: moderationReports.category, reason: moderationReports.description,
      }).from(moderationReports).where(and(
        eq(moderationReports.targetKind, "cat"), inArray(moderationReports.status, ["open", "reviewing"]),
        sql`starts_with(${moderationReports.category}, 'duplicate_cat:')`,
      )).orderBy(asc(moderationReports.createdAt), asc(moderationReports.id)).limit(100);
      return ok(ctx, reports.flatMap(({ category, ...report }) => {
        const candidate = Uuid.safeParse(category.slice("duplicate_cat:".length));
        return candidate.success ? [{ ...report, candidateId: candidate.data }] : [];
      }));
    }),
    decide: withApi<{ id: string; mergeId: string }>(async (request, ctx) => {
      const actor = await session(request);
      if (actor.status !== "active" || !reviewer(actor.userId)) throw new ApiError("FORBIDDEN");
      const id = idFrom(ctx.params);
      const mergeId = idFrom({ id: ctx.params.mergeId });
      const input = await parseJson(request, MergeDecision);
      const result = await db().transaction(async (tx) => {
        const [report] = await tx.select().from(moderationReports).where(and(
          eq(moderationReports.id, mergeId), eq(moderationReports.targetKind, "cat"), eq(moderationReports.targetId, id),
        )).for("update");
        if (!report?.category.startsWith("duplicate_cat:")) throw new ApiError("NOT_FOUND");
        const candidate = Uuid.safeParse(report.category.slice("duplicate_cat:".length));
        if (!candidate.success) throw new ApiError("NOT_FOUND");
        if (report.reporterId === actor.userId) throw new ApiError("FORBIDDEN");
        if (report.status !== "open" && report.status !== "reviewing") throw new ApiError("CONFLICT");
        const now = new Date();
        const canonicalId = input.decision === "approve" ? input.canonicalId : null;
        const status = canonicalId ? "actioned" : "dismissed";
        const changes: Record<string, unknown> = { catId: id, candidateId: candidate.data, canonicalId };
        if (canonicalId) {
          if (canonicalId !== id && canonicalId !== candidate.data) throw new ApiError("VALIDATION_FAILED");
          const sourceId = canonicalId === id ? candidate.data : id;
          const records = await tx.select().from(cats).where(and(visible, inArray(cats.id, [id, candidate.data])))
            .orderBy(cats.id).for("update");
          const source = records.find((cat) => cat.id === sourceId);
          const canonical = records.find((cat) => cat.id === canonicalId);
          if (!source || !canonical) throw new ApiError("CONFLICT");

          const movedSightings = await tx.update(sightings).set({ catId: canonicalId })
            .where(eq(sightings.catId, sourceId)).returning({ id: sightings.id });
          const movedExpenses = await tx.update(expenses).set({ targetId: canonicalId })
            .where(and(eq(expenses.targetKind, "cat"), eq(expenses.targetId, sourceId))).returning({ id: expenses.id });
          const movedFundraisers = await tx.update(fundraisers).set({ targetId: canonicalId, version: sql`${fundraisers.version} + 1` })
            .where(and(eq(fundraisers.targetKind, "cat"), eq(fundraisers.targetId, sourceId))).returning({ id: fundraisers.id });
          const aliases = await tx.update(cats).set({ canonicalCatId: canonicalId, updatedAt: now, version: sql`${cats.version} + 1` })
            .where(eq(cats.canonicalCatId, sourceId)).returning({ id: cats.id });
          await tx.update(cats).set({ canonicalCatId: canonicalId, lifecycle: "merged", updatedAt: now, version: source.version + 1 })
            .where(eq(cats.id, sourceId));
          const useSourceLocation = source.lastSeenAt && (!canonical.lastSeenAt || source.lastSeenAt > canonical.lastSeenAt);
          await tx.update(cats).set({
            updatedAt: now, version: canonical.version + 1,
            needs: [...new Set([...canonical.needs, ...source.needs])],
            ...(useSourceLocation ? { lastSeenAt: source.lastSeenAt, publicCellId: source.publicCellId, publicAreaLabel: source.publicAreaLabel } : {}),
          }).where(eq(cats.id, canonicalId));
          Object.assign(changes, {
            sourceId, aliases: aliases.map(({ id }) => id),
            sightings: movedSightings.map(({ id }) => id),
            expenses: movedExpenses.map(({ id }) => id),
            fundraisers: movedFundraisers.map(({ id }) => id),
            previousCanonical: {
              needs: canonical.needs, lastSeenAt: canonical.lastSeenAt?.toISOString(),
              publicCellId: canonical.publicCellId, publicAreaLabel: canonical.publicAreaLabel,
            },
          });
        }
        await tx.update(moderationReports).set({ status, moderatorId: actor.userId, decidedAt: now, decisionReason: input.reason })
          .where(eq(moderationReports.id, mergeId));
        await tx.insert(auditLogs).values({
          actorId: actor.userId, action: canonicalId ? "cat.merge_approved" : "cat.merge_rejected",
          resourceKind: "moderation_report", resourceId: mergeId, requestId: ctx.requestId, changes,
        });
        return { id: mergeId, status, canonicalId };
      });
      return ok(ctx, result);
    }),
    request: withApi<Params>(async (request, ctx) => {
      const actor = await session(request);
      if (actor.status !== "active") throw new ApiError("FORBIDDEN");
      const id = idFrom(ctx.params);
      const { candidateId, reason } = await parseJson(request, MergeRequest);
      if (id === candidateId) throw new ApiError("VALIDATION_FAILED");
      const result = await db().transaction(async (tx) => {
        const rows = await tx.select({ id: cats.id }).from(cats)
          .where(and(visible, inArray(cats.id, [id, candidateId]))).orderBy(cats.id).for("update");
        if (rows.length !== 2) throw new ApiError("NOT_FOUND");
        const [existing] = await tx.select({ id: moderationReports.id, status: moderationReports.status }).from(moderationReports)
          .where(and(eq(moderationReports.targetKind, "cat"), inArray(moderationReports.status, ["open", "reviewing"]),
            or(and(eq(moderationReports.targetId, id), eq(moderationReports.category, category(candidateId))),
              and(eq(moderationReports.targetId, candidateId), eq(moderationReports.category, category(id))))));
        if (existing) throw new ApiError("CONFLICT", { message: "برای این دو پرونده درخواست بررسی باز است." });
        const [report] = await tx.insert(moderationReports).values({
          reporterId: actor.userId, targetKind: "cat", targetId: id, category: category(candidateId), description: reason,
        }).returning({ id: moderationReports.id });
        await tx.insert(auditLogs).values({
          actorId: actor.userId, action: "cat.merge_requested", resourceKind: "moderation_report", resourceId: report!.id,
          requestId: ctx.requestId, changes: { catId: id, candidateId },
        });
        return { id: report!.id, status: "open" };
      });
      return ok(ctx, result, { status: 201 });
    }),
  };
}

export const duplicateHandlers = createDuplicateHandlers(getDb, (request) => authHandlers().requireSession(request));
