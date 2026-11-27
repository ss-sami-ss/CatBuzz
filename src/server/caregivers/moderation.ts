import { and, asc, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { Uuid } from "@/shared/contracts/common";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, helpRequests, moderationReports, outboxEvents, placementCats, placements } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, withApi } from "../http/respond";
import { serverEnv } from "../env";

export const PlacementComplaint = z.strictObject({
  category: z.enum(["welfare", "privacy", "conduct"]),
  description: z.string().trim().min(5).max(1500),
});
export const PlacementComplaintDecision = z.strictObject({
  decision: z.enum(["actioned", "dismissed"]), reason: z.string().trim().min(2).max(500),
});

export function createPlacementModeration(db: () => Db, session: (request: Request) => Promise<SessionUser>, reviewer: (id: string) => boolean) {
  async function active(request: Request) {
    const actor = await session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    file: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const input = await parseJson(request, PlacementComplaint);
      const result = await db().transaction(async (tx) => {
        const [stay] = await tx.select({ id: placements.id }).from(placements).where(and(
          eq(placements.id, id.data), or(eq(placements.caregiverId, actor), eq(placements.requesterId, actor)),
        )).for("update");
        if (!stay) throw new ApiError("NOT_FOUND");
        const [prior] = await tx.select({ id: moderationReports.id, status: moderationReports.status }).from(moderationReports).where(and(
          eq(moderationReports.targetKind, "placement"), eq(moderationReports.targetId, stay.id), eq(moderationReports.reporterId, actor),
          eq(moderationReports.category, input.category), inArray(moderationReports.status, ["open", "reviewing"]),
        )).limit(1);
        if (prior) return prior;
        const [row] = await tx.insert(moderationReports).values({
          targetKind: "placement", targetId: stay.id, reporterId: actor, ...input,
        }).returning({ id: moderationReports.id, status: moderationReports.status });
        if (input.category === "welfare") {
          const affected = await tx.select({ catId: placementCats.catId }).from(placementCats).where(eq(placementCats.placementId, stay.id));
          if (affected.length) {
            const reports = await tx.insert(helpRequests).values(affected.map(({ catId }) => ({
              catId, reporterId: actor, needType: "placement_welfare", urgency: "high" as const,
            }))).returning({ id: helpRequests.id });
            await tx.insert(outboxEvents).values(reports.map(({ id }) => ({ type: "help.reported", aggregateId: id })));
          }
        }
        return row!;
      });
      return ok(ctx, result, { status: 201 });
    }),
    list: withApi(async (request, ctx) => {
      const actor = await active(request);
      if (!reviewer(actor)) throw new ApiError("FORBIDDEN");
      const rows = await db().select({
        id: moderationReports.id, placementId: moderationReports.targetId, category: moderationReports.category,
        description: moderationReports.description, status: moderationReports.status,
      }).from(moderationReports).where(and(eq(moderationReports.targetKind, "placement"),
        inArray(moderationReports.status, ["open", "reviewing"])))
        .orderBy(asc(moderationReports.createdAt), asc(moderationReports.id)).limit(50);
      return ok(ctx, rows);
    }),
    decide: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await active(request);
      if (!reviewer(actor)) throw new ApiError("FORBIDDEN");
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const input = await parseJson(request, PlacementComplaintDecision);
      const result = await db().transaction(async (tx) => {
        const [row] = await tx.select().from(moderationReports).where(and(eq(moderationReports.id, id.data),
          eq(moderationReports.targetKind, "placement"))).for("update");
        if (!row) throw new ApiError("NOT_FOUND");
        if (row.reporterId === actor || !["open", "reviewing"].includes(row.status)) throw new ApiError("CONFLICT");
        await tx.update(moderationReports).set({ status: input.decision, decisionReason: input.reason, moderatorId: actor, decidedAt: new Date() })
          .where(eq(moderationReports.id, row.id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "placement.complaint_decided", resourceKind: "moderation_report",
          resourceId: row.id, requestId: ctx.requestId, changes: { status: input.decision } });
        return { id: row.id, status: input.decision };
      });
      return ok(ctx, result);
    }),
  };
}

export const placementModeration = createPlacementModeration(getDb, (request) => authHandlers().requireSession(request),
  (id) => serverEnv().TRIAGE_REVIEWER_IDS.has(id));
