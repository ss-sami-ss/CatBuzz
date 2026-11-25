import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { Uuid } from "@/shared/contracts/common";
import { CounselingAssignment, CounselingConsent, CounselingInput, CounselingRevoke, counselingPolicyVersion } from "@/shared/contracts/counseling";
import { requireProfessionalCredential } from "../auth/access-policy";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, counselingAssignments, counselingConsents, counselingRequests, outboxEvents, userPrivate, users } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, withApi } from "../http/respond";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Params = { id: string };
type Deps = { db: () => Db; session: (request: Request) => Promise<SessionUser>; reviewer: (id: string) => boolean; now: () => Date };
const purpose = "animal_behavior_counseling";
const requestSummary = { id: counselingRequests.id, topic: counselingRequests.topic,
  status: counselingRequests.status, version: counselingRequests.version, createdAt: counselingRequests.createdAt };

function idFrom({ id }: Params) {
  const parsed = Uuid.safeParse(id);
  if (!parsed.success) throw new ApiError("NOT_FOUND");
  return parsed.data;
}

async function lockRequest(tx: Tx, id: string) {
  const [row] = await tx.select().from(counselingRequests).where(eq(counselingRequests.id, id)).for("update");
  if (!row) throw new ApiError("NOT_FOUND");
  return row;
}

async function activeConsent(tx: Tx, requestId: string, subjectUserId: string) {
  const [consent] = await tx.select().from(counselingConsents).where(and(
    eq(counselingConsents.requestId, requestId), eq(counselingConsents.subjectUserId, subjectUserId),
    isNull(counselingConsents.revokedAt), eq(counselingConsents.purpose, purpose),
    eq(counselingConsents.policyVersion, counselingPolicyVersion),
  )).orderBy(desc(counselingConsents.grantedAt), desc(counselingConsents.id)).limit(1);
  return consent;
}

async function verifiedContact(tx: Tx, subjectUserId: string, channel: string | null) {
  const [profile] = await tx.select({ email: userPrivate.verifiedEmail, phone: userPrivate.verifiedPhone })
    .from(userPrivate).innerJoin(users, eq(users.id, userPrivate.userId))
    .where(and(eq(userPrivate.userId, subjectUserId), eq(users.status, "active"))).for("share");
  return channel === "email" ? profile?.email : channel === "phone" ? profile?.phone : null;
}

export function createCounselingHandlers(deps: Deps) {
  async function active(request: Request) {
    const actor = await deps.session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    create: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, CounselingInput);
      const [saved] = await deps.db().insert(counselingRequests).values({
        requesterId: actor, subjectUserId: actor, topic: input.topic, descriptionPrivate: input.description, status: "awaiting_consent",
      }).returning(requestSummary);
      return ok(ctx, saved, { status: 201 });
    }),
    list: withApi(async (request, ctx) => {
      const actor = await active(request);
      const rows = await deps.db().select({ ...requestSummary, hasConsent: sql<boolean>`exists (
        select 1 from counseling_consents c where c.request_id = counseling_requests.id
          and c.subject_user_id = counseling_requests.subject_user_id
          and c.policy_version = ${counselingPolicyVersion}
          and c.purpose = ${purpose} and c.revoked_at is null
      )` }).from(counselingRequests)
        .where(eq(counselingRequests.subjectUserId, actor))
        .orderBy(desc(counselingRequests.createdAt), desc(counselingRequests.id)).limit(50);
      return ok(ctx, rows);
    }),
    consent: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const input = await parseJson(request, CounselingConsent);
      const data = await deps.db().transaction(async (tx) => {
        const row = await lockRequest(tx, id);
        if (row.subjectUserId !== actor) throw new ApiError("NOT_FOUND");
        if (row.version !== input.version || !["awaiting_consent", "submitted"].includes(row.status) ||
          await activeConsent(tx, id, actor)) throw new ApiError("CONFLICT");
        if (!await verifiedContact(tx, actor, input.channel)) throw new ApiError("VALIDATION_FAILED", {
          fieldErrors: { channel: ["ابتدا این راه تماس را در حساب خود تأیید کنید."] },
        });
        const [consent] = await tx.insert(counselingConsents).values({
          requestId: id, subjectUserId: actor, purpose, policyVersion: input.policyVersion,
          grantedAt: deps.now(), evidence: input.channel,
        }).returning({ id: counselingConsents.id });
        await tx.update(counselingRequests).set({ version: row.version + 1 }).where(eq(counselingRequests.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "counseling.consent_granted", resourceKind: "counseling_request",
          resourceId: id, requestId: ctx.requestId, changes: { consentId: consent!.id, policyVersion: input.policyVersion } });
        return { id, consentId: consent!.id, version: row.version + 1 };
      });
      return ok(ctx, data, { status: 201 });
    }),
    assign: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      if (!deps.reviewer(actor)) throw new ApiError("FORBIDDEN");
      const id = idFrom(ctx.params);
      const { version, counselorId } = await parseJson(request, CounselingAssignment);
      const result = await deps.db().transaction(async (tx) => {
        const row = await lockRequest(tx, id);
        if (!row.subjectUserId || row.version !== version || !["awaiting_consent", "submitted"].includes(row.status)) throw new ApiError("CONFLICT");
        const consent = await activeConsent(tx, id, row.subjectUserId);
        if (!consent || counselorId.toLowerCase() === row.subjectUserId || !await verifiedContact(tx, row.subjectUserId, consent.evidence)) throw new ApiError("FORBIDDEN");
        await requireProfessionalCredential(tx, counselorId, "counselor", deps.now());
        const [assignment] = await tx.insert(counselingAssignments).values({ requestId: id, counselorId, consentId: consent.id })
          .returning({ id: counselingAssignments.id });
        await tx.update(counselingRequests).set({ status: "assigned", version: version + 1 }).where(eq(counselingRequests.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "counseling.assigned", resourceKind: "counseling_request",
          resourceId: id, requestId: ctx.requestId, changes: { assignmentId: assignment!.id } });
        return { id, assignmentId: assignment!.id, version: version + 1 };
      });
      return ok(ctx, result, { status: 201 });
    }),
    get: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const data = await deps.db().transaction(async (tx) => {
        const row = await lockRequest(tx, id);
        if (!row.subjectUserId) throw new ApiError("NOT_FOUND");
        const consent = await activeConsent(tx, id, row.subjectUserId);
        const detail = { id, topic: row.topic, description: row.descriptionPrivate, status: row.status, version: row.version };
        if (row.subjectUserId === actor) return { ...detail, hasConsent: Boolean(consent) };
        if (!consent || row.status !== "assigned") throw new ApiError("NOT_FOUND");
        const [assignment] = await tx.select({ id: counselingAssignments.id }).from(counselingAssignments).where(and(
          eq(counselingAssignments.requestId, id), eq(counselingAssignments.consentId, consent.id),
          eq(counselingAssignments.counselorId, actor), isNull(counselingAssignments.endedAt),
        ));
        if (!assignment) throw new ApiError("NOT_FOUND");
        await requireProfessionalCredential(tx, actor, "counselor", deps.now());
        const contact = await verifiedContact(tx, row.subjectUserId, consent.evidence);
        if (!contact) throw new ApiError("FORBIDDEN");
        await tx.insert(auditLogs).values({ actorId: actor, action: "counseling.contact_accessed", resourceKind: "counseling_request",
          resourceId: id, requestId: ctx.requestId, changes: { assignmentId: assignment.id } });
        return { ...detail, contact: { channel: consent.evidence, value: contact } };
      });
      return ok(ctx, data);
    }),
    revoke: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const { version } = await parseJson(request, CounselingRevoke);
      const data = await deps.db().transaction(async (tx) => {
        const row = await lockRequest(tx, id);
        if (row.subjectUserId !== actor) throw new ApiError("NOT_FOUND");
        if (row.status === "withdrawn" && version + 1 === row.version) return { id, status: row.status, version: row.version };
        if (row.version !== version || row.status === "closed" || row.status === "withdrawn") throw new ApiError("CONFLICT");
        const now = deps.now();
        await tx.update(counselingConsents).set({ revokedAt: now }).where(and(eq(counselingConsents.requestId, id),
          eq(counselingConsents.subjectUserId, actor), isNull(counselingConsents.revokedAt)));
        await tx.update(counselingAssignments).set({ endedAt: now }).where(and(eq(counselingAssignments.requestId, id), isNull(counselingAssignments.endedAt)));
        // A relayed job will observe this terminal outbox status before doing any work.
        await tx.update(outboxEvents).set({ status: "failed" }).where(and(eq(outboxEvents.aggregateId, id),
          eq(outboxEvents.type, "counseling.contact"), eq(outboxEvents.status, "pending")));
        const [saved] = await tx.update(counselingRequests).set({ status: "withdrawn", version: version + 1 })
          .where(eq(counselingRequests.id, id)).returning({ id: counselingRequests.id, status: counselingRequests.status, version: counselingRequests.version });
        await tx.insert(auditLogs).values({ actorId: actor, action: "counseling.consent_revoked", resourceKind: "counseling_request",
          resourceId: id, requestId: ctx.requestId, changes: {} });
        return saved;
      });
      return ok(ctx, data);
    }),
    queue: withApi(async (request, ctx) => {
      const actor = await active(request);
      if (!deps.reviewer(actor)) throw new ApiError("FORBIDDEN");
      const rows = await deps.db().select({
        id: counselingRequests.id, status: counselingRequests.status, version: counselingRequests.version, createdAt: counselingRequests.createdAt,
      }).from(counselingRequests).where(and(or(eq(counselingRequests.status, "submitted"), eq(counselingRequests.status, "awaiting_consent")),
        sql`exists (select 1 from ${counselingConsents} where ${counselingConsents.requestId} = ${counselingRequests.id}
          and ${counselingConsents.subjectUserId} = ${counselingRequests.subjectUserId}
          and ${counselingConsents.purpose} = ${purpose} and ${counselingConsents.policyVersion} = ${counselingPolicyVersion}
          and ${counselingConsents.revokedAt} is null)`,
      )).orderBy(counselingRequests.createdAt, counselingRequests.id).limit(50);
      return ok(ctx, rows);
    }),
  };
}

export const counselingHandlers = createCounselingHandlers({
  db: getDb, session: (request) => authHandlers().requireSession(request), now: () => new Date(),
  reviewer: (id) => (process.env.COUNSELING_REVIEWER_IDS ?? "").split(",").some((value) => value.trim().toLowerCase() === id),
});
