import { and, desc, eq, sql } from "drizzle-orm";
import { EducationQuery, PublishEducation, ReviewHazard, SubmitHazard } from "@/shared/contracts/education";
import { Uuid } from "@/shared/contracts/common";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, educationRevisions, hazardReports, users } from "../db/schema";
import { serverEnv } from "../env";
import { ApiError } from "../http/api-error";
import { ok, parseJson, parseQuery, withApi } from "../http/respond";
import { enforceRate } from "../rate-limit";
import { getRedis } from "../redis";
import { z } from "zod";

type Dependencies = {
  db: () => Db;
  session: (request: Request) => Promise<SessionUser>;
  reviewer: (id: string) => boolean;
  now: () => Date;
  rateLimit: (id: string) => Promise<void>;
};
const receipt = { id: hazardReports.id, status: hazardReports.status, version: hazardReports.version };
const queueQuery = z.strictObject({ status: z.enum(["pending", "published"]).default("pending") });

export function createEducationHandlers(deps: Dependencies) {
  async function actor(request: Request, review = false) {
    const session = await deps.session(request);
    if (session.status !== "active" || (review && !deps.reviewer(session.userId))) throw new ApiError("FORBIDDEN");
    return session.userId;
  }

  return {
    articles: withApi(async (request, ctx) => {
      const { q, topic } = parseQuery(request, EducationQuery);
      const db = deps.db();
      const latest = db.selectDistinctOn([educationRevisions.slug]).from(educationRevisions)
        .orderBy(educationRevisions.slug, desc(educationRevisions.revision)).as("latest");
      const rows = await db.select({
        slug: latest.slug, version: latest.revision, topic: latest.topic, title: latest.title, body: latest.body,
        reviewedAt: latest.reviewedAt, reviewerName: users.username,
      }).from(latest).innerJoin(users, eq(users.id, latest.reviewerId))
        .where(and(topic ? eq(latest.topic, topic) : undefined,
          q ? sql`strpos(lower(${latest.title} || ' ' || ${latest.body}), lower(${q})) > 0` : undefined))
        .orderBy(desc(latest.reviewedAt), latest.slug).limit(50);
      return ok(ctx, rows);
    }),
    publishArticle: withApi(async (request, ctx) => {
      const reviewerId = await actor(request, true);
      const { version, ...input } = await parseJson(request, PublishEducation);
      return deps.db().transaction(async (tx) => {
        const [current] = await tx.select({ revision: educationRevisions.revision }).from(educationRevisions)
          .where(eq(educationRevisions.slug, input.slug)).orderBy(desc(educationRevisions.revision)).limit(1);
        if ((current?.revision ?? 0) !== version) throw new ApiError("VERSION_CONFLICT");
        const [row] = await tx.insert(educationRevisions).values({
          ...input, revision: version + 1, reviewerId, reviewedAt: deps.now(),
        }).onConflictDoNothing({ target: [educationRevisions.slug, educationRevisions.revision] })
          .returning({ id: educationRevisions.id, slug: educationRevisions.slug, version: educationRevisions.revision });
        if (!row) throw new ApiError("VERSION_CONFLICT");
        await tx.insert(auditLogs).values({
          actorId: reviewerId, action: "education.published", resourceKind: "education_revision", resourceId: row.id, requestId: ctx.requestId,
        });
        return ok(ctx, { slug: row.slug, version: row.version }, { status: 201 });
      });
    }),
    hazards: withApi(async (_request, ctx) => {
      const rows = await deps.db().select({ id: hazardReports.id, category: hazardReports.category,
        summary: hazardReports.publicSummary, cellId: hazardReports.publicCellId, reviewedAt: hazardReports.reviewedAt,
      }).from(hazardReports).where(eq(hazardReports.status, "published"))
        .orderBy(desc(hazardReports.reviewedAt), desc(hazardReports.id)).limit(50);
      return ok(ctx, rows);
    }),
    submitHazard: withApi(async (request, ctx) => {
      const reporterId = await actor(request);
      const { clientReportId, category, description } = await parseJson(request, SubmitHazard);
      await deps.rateLimit(reporterId);
      const db = deps.db();
      const [saved] = await db.insert(hazardReports).values({ reporterId, clientReportId, category, privateDescription: description })
        .onConflictDoNothing({ target: [hazardReports.reporterId, hazardReports.clientReportId] }).returning(receipt);
      if (saved) return ok(ctx, saved, { status: 201 });
      const [previous] = await db.select({ ...receipt, category: hazardReports.category, description: hazardReports.privateDescription })
        .from(hazardReports).where(and(eq(hazardReports.reporterId, reporterId), eq(hazardReports.clientReportId, clientReportId)));
      if (!previous || previous.category !== category || previous.description !== description) throw new ApiError("CONFLICT");
      return ok(ctx, { id: previous.id, status: previous.status, version: previous.version });
    }),
    hazardQueue: withApi(async (request, ctx) => {
      await actor(request, true);
      const { status } = parseQuery(request, queueQuery);
      const rows = await deps.db().select({ ...receipt, category: hazardReports.category,
        description: hazardReports.privateDescription, createdAt: hazardReports.createdAt,
        summary: hazardReports.publicSummary, cellId: hazardReports.publicCellId,
      }).from(hazardReports).where(eq(hazardReports.status, status))
        .orderBy(hazardReports.createdAt, hazardReports.id).limit(50);
      return ok(ctx, rows);
    }),
    reviewHazard: withApi<{ id: string }>(async (request, ctx) => {
      const reviewer = await actor(request, true);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const input = await parseJson(request, ReviewHazard);
      return deps.db().transaction(async (tx) => {
        const [row] = await tx.select({ reporter: hazardReports.reporterId, version: hazardReports.version, status: hazardReports.status })
          .from(hazardReports).where(eq(hazardReports.id, id.data)).for("update");
        if (!row) throw new ApiError("NOT_FOUND");
        if (row.reporter === reviewer) throw new ApiError("FORBIDDEN");
        if (row.version !== input.version) throw new ApiError("VERSION_CONFLICT");
        if (row.status === "dismissed" || (row.status !== "pending" && input.action === "publish")) throw new ApiError("CONFLICT");
        const [changed] = await tx.update(hazardReports).set({
          ...(input.action === "publish" ? { status: "published", publicSummary: input.summary, publicCellId: input.cellId }
            : { status: "dismissed", publicSummary: null, publicCellId: null }),
          version: row.version + 1, reviewedBy: reviewer, reviewedAt: deps.now(),
        }).where(eq(hazardReports.id, id.data)).returning(receipt);
        await tx.insert(auditLogs).values({
          actorId: reviewer, action: "hazard." + input.action, resourceKind: "hazard_report", resourceId: id.data, requestId: ctx.requestId,
        });
        return ok(ctx, changed);
      });
    }),
  };
}

export const educationHandlers = createEducationHandlers({
  db: getDb, session: (request) => authHandlers().requireSession(request),
  reviewer: (id) => serverEnv().TRIAGE_REVIEWER_IDS.has(id), now: () => new Date(),
  rateLimit: (id) => enforceRate(getRedis(serverEnv().REDIS_URL), { name: "hazard-report", limit: 20, windowSec: 600 }, id),
});
