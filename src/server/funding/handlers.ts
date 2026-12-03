import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { Uuid } from "@/shared/contracts/common";
import { ExpenseInput, FundraiserInput, FundingReceipt, FundingReview, FundingTarget } from "@/shared/contracts/funding";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, catMedia, cats, colonies, expenses, fundraisers, idempotencyKeys, media, missions, placementCats, placements, users, veterinaryAttachments } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, parseQuery, withApi } from "../http/respond";
import { getMediaStorage } from "../media/storage";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Target = z.infer<typeof FundingTarget>;
type Receipt = z.infer<typeof FundingReceipt>;
type Id = { id: string };
type Dependencies = {
  db: () => Db;
  session: (request: Request) => Promise<SessionUser>;
  reviewer: (id: string) => boolean;
  readImage: (key: string, max: number) => Promise<Uint8Array | null>;
  now: () => Date;
};
const noGateway = { checkoutAvailable: false as const };
const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" });

function uuid(input: string) {
  const parsed = Uuid.safeParse(input);
  if (!parsed.success) throw new ApiError("NOT_FOUND");
  return parsed.data.toLowerCase();
}

async function assertTarget(db: Pick<Db, "select">, target: Target) {
  const { targetId: id, targetKind: kind } = target;
  const [row] = kind === "cat"
    ? await db.select({ id: cats.id }).from(cats).where(and(eq(cats.id, id), eq(cats.custody, "street"), eq(cats.lifecycle, "active"), isNull(cats.archivedAt)))
    : kind === "colony"
      ? await db.select({ id: colonies.id }).from(colonies).where(and(eq(colonies.id, id), isNull(colonies.archivedAt)))
      : await db.select({ id: missions.id }).from(missions).where(eq(missions.id, id));
  if (!row) throw new ApiError("NOT_FOUND");
}

export function createFundingHandlers(deps: Dependencies) {
  async function active(request: Request) {
    const actor = await deps.session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  async function reviewer(request: Request) {
    const actor = await active(request);
    if (!deps.reviewer(actor)) throw new ApiError("FORBIDDEN");
    return actor;
  }

  async function createOnce(
    request: Request, actor: string, endpoint: string, input: object, write: (tx: Tx) => Promise<Receipt>,
  ) {
    const key = request.headers.get("idempotency-key");
    if (!key || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw new ApiError("BAD_REQUEST");
    const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const now = deps.now();
    return deps.db().transaction(async (tx) => {
      // The account row serializes retries across this actor's financial writes.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, actor)).for("no key update");
      const scope = and(eq(idempotencyKeys.actorId, actor), eq(idempotencyKeys.endpoint, endpoint), eq(idempotencyKeys.key, key));
      const [prior] = await tx.select().from(idempotencyKeys).where(scope);
      if (prior && prior.expiresAt > now) {
        if (prior.requestHash !== requestHash) throw new ApiError("IDEMPOTENCY_KEY_REUSED");
        return FundingReceipt.parse(prior.responseBody);
      }
      if (prior) await tx.delete(idempotencyKeys).where(scope);
      const receipt = await write(tx);
      await tx.insert(idempotencyKeys).values({
        actorId: actor, endpoint, key, requestHash, responseStatus: 201, responseBody: receipt,
        expiresAt: new Date(now.getTime() + 86_400_000),
      });
      return receipt;
    });
  }

  return {
    queue: withApi(async (request, ctx) => {
      const actor = await reviewer(request);
      const db = deps.db();
      const [requests, invoices] = await Promise.all([
        db.select().from(fundraisers).where(and(eq(fundraisers.status, "pending_review"), sql`${fundraisers.ownerId} <> ${actor}::uuid`))
          .orderBy(fundraisers.createdAt, fundraisers.id).limit(50),
        db.select({
          id: expenses.id, targetKind: expenses.targetKind, targetId: expenses.targetId, catId: expenses.catId, amountMinor: expenses.amountMinor,
          currency: expenses.currency, category: expenses.category, incurredAt: expenses.incurredAt, missingInvoiceReason: expenses.missingInvoiceReason,
          hasInvoice: sql<boolean>`${expenses.originalInvoiceMediaId} is not null`,
          hasRedactedInvoice: sql<boolean>`${expenses.redactedInvoiceMediaId} is not null`,
        }).from(expenses).where(and(eq(expenses.reviewStatus, "pending"), sql`${expenses.payerId} <> ${actor}::uuid`))
          .orderBy(expenses.createdAt, expenses.id).limit(50),
      ]);
      return ok(ctx, { fundraisers: requests, expenses: invoices });
    }),
    placementExpenses: withApi<Id>(async (request, ctx) => {
      const actor = await active(request);
      const id = uuid(ctx.params.id);
      const db = deps.db();
      const [stay] = await db.select({ id: placements.id }).from(placements).where(and(eq(placements.id, id),
        eq(placements.kind, "foster"), inArray(placements.status, ["in_care", "ended"]),
        or(eq(placements.caregiverId, actor), eq(placements.requesterId, actor))));
      if (!stay) throw new ApiError("NOT_FOUND");
      const rows = await db.select({
        id: expenses.id, catId: expenses.catId, amountMinor: expenses.amountMinor, currency: expenses.currency,
        category: expenses.category, incurredAt: expenses.incurredAt, reviewStatus: expenses.reviewStatus,
        own: sql<boolean>`${expenses.payerId} = ${actor}::uuid`,
        hasOriginal: sql<boolean>`${expenses.originalInvoiceMediaId} is not null`,
        hasRedacted: sql<boolean>`${expenses.redactedInvoiceMediaId} is not null`,
      }).from(expenses).where(and(eq(expenses.targetKind, "placement"), eq(expenses.targetId, id)))
        .orderBy(desc(expenses.incurredAt), desc(expenses.id)).limit(50);
      return ok(ctx, rows.map(({ own, hasOriginal, hasRedacted, ...row }) => ({
        ...row, originalUrl: own && hasOriginal ? `/api/v1/expenses/${row.id}/invoice?original=true` : null,
        invoiceUrl: hasRedacted && row.reviewStatus === "approved" ? `/api/v1/expenses/${row.id}/invoice` : null,
      })));
    }),
    fundraisers: withApi(async (request, ctx) => {
      const target = parseQuery(request, FundingTarget);
      if (target.targetKind === "mission") await active(request);
      const db = deps.db();
      await assertTarget(db, target);
      const rows = await db.select({
        id: fundraisers.id, title: fundraisers.title, description: fundraisers.description, goalMinor: fundraisers.goalMinor,
        currency: fundraisers.currency, recipientDescription: fundraisers.recipientDescription,
        excessPolicy: fundraisers.excessPolicy, status: fundraisers.status,
      }).from(fundraisers).where(and(eq(fundraisers.targetKind, target.targetKind), eq(fundraisers.targetId, target.targetId),
        inArray(fundraisers.status, ["published", "closed"]))).orderBy(desc(fundraisers.createdAt), desc(fundraisers.id)).limit(50);
      return ok(ctx, rows.map((row) => ({ ...row, ...noGateway })));
    }),
    createFundraiser: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, FundraiserInput);
      const receipt = await createOnce(request, actor, "/fundraisers", input, async (tx) => {
        await assertTarget(tx, input);
        const [row] = await tx.insert(fundraisers).values({ ...input, ownerId: actor, status: "pending_review" })
          .returning({ id: fundraisers.id, status: fundraisers.status });
        return row!;
      });
      return ok(ctx, { ...receipt, ...noGateway }, { status: 201 });
    }),
    reviewFundraiser: withApi<Id>(async (request, ctx) => {
      const actor = await reviewer(request);
      const id = uuid(ctx.params.id);
      const input = await parseJson(request, FundingReview);
      const result = await deps.db().transaction(async (tx) => {
        const [row] = await tx.select().from(fundraisers).where(eq(fundraisers.id, id)).for("update");
        if (!row) throw new ApiError("NOT_FOUND");
        if (row.ownerId === actor) throw new ApiError("FORBIDDEN");
        if (row.status !== "pending_review") throw new ApiError("CONFLICT");
        const status = input.decision === "approve" ? "published" : "rejected";
        await tx.update(fundraisers).set({ status, reviewReason: input.reason, version: row.version + 1 }).where(eq(fundraisers.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "fundraiser.reviewed", resourceKind: "fundraiser",
          resourceId: id, requestId: ctx.requestId, changes: { status } });
        return { id, status, ...noGateway };
      });
      return ok(ctx, result);
    }),
    expenses: withApi(async (request, ctx) => {
      const target = parseQuery(request, FundingTarget);
      if (target.targetKind === "mission") await active(request);
      const db = deps.db();
      await assertTarget(db, target);
      const rows = await db.select({
        id: expenses.id, fundraiserId: expenses.fundraiserId, amountMinor: expenses.amountMinor, currency: expenses.currency,
        category: expenses.category, day: sql<string>`to_char(${expenses.incurredAt} at time zone 'UTC', 'YYYY-MM-DD')`,
        reviewStatus: expenses.reviewStatus, hasInvoice: sql<boolean>`${expenses.originalInvoiceMediaId} is not null`,
        hasRedactedInvoice: sql<boolean>`${expenses.redactedInvoiceMediaId} is not null`,
      }).from(expenses).where(and(eq(expenses.targetKind, target.targetKind), eq(expenses.targetId, target.targetId)))
        .orderBy(desc(expenses.incurredAt), desc(expenses.id)).limit(50);
      return ok(ctx, rows.map(({ hasRedactedInvoice, ...row }) => ({
        ...row, category: row.reviewStatus === "approved" ? row.category : null, invoiceUrl: row.reviewStatus === "approved" && hasRedactedInvoice ? "/api/v1/expenses/" + row.id + "/invoice" : null,
      })));
    }),
    createExpense: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, ExpenseInput);
      const incurredAt = new Date(input.incurredAt);
      if (incurredAt > deps.now()) throw new ApiError("VALIDATION_FAILED");
      const receipt = await createOnce(request, actor, "/expenses", input, async (tx) => {
        if (input.targetKind === "placement") {
          const [stay] = await tx.select().from(placements).where(eq(placements.id, input.targetId)).for("update");
          if (!stay || stay.kind !== "foster" || !["in_care", "ended"].includes(stay.status) ||
            (stay.caregiverId !== actor && stay.requesterId !== actor)) throw new ApiError("NOT_FOUND");
          const [cat] = await tx.select({ id: cats.id }).from(placementCats).innerJoin(cats, eq(cats.id, placementCats.catId))
            .where(and(eq(placementCats.placementId, stay.id), eq(cats.id, input.catId!), eq(cats.custody, "street")));
          if (!cat) throw new ApiError("NOT_FOUND");
          const day = localDay.format(incurredAt);
          if (!stay.caregiverHandoverAt || !stay.requesterHandoverAt ||
            incurredAt < stay.caregiverHandoverAt || incurredAt < stay.requesterHandoverAt ||
            (stay.endedAt && incurredAt > stay.endedAt) || day < stay.fromDate || (stay.toDate && day >= stay.toDate)) {
            throw new ApiError("VALIDATION_FAILED");
          }
        } else await assertTarget(tx, { targetKind: input.targetKind, targetId: input.targetId });
        if (input.fundraiserId) {
          const [fundraiser] = await tx.select().from(fundraisers).where(eq(fundraisers.id, input.fundraiserId)).for("update");
          if (!fundraiser || fundraiser.ownerId !== actor || fundraiser.targetKind !== input.targetKind ||
            fundraiser.targetId !== input.targetId.toLowerCase() || fundraiser.currency !== input.currency) throw new ApiError("FORBIDDEN");
        }
        const ids = [input.originalInvoiceMediaId, input.redactedInvoiceMediaId].flatMap((id) => id ? [id.toLowerCase()] : []);
        if (ids.length) {
          const files = await tx.select({ id: media.id }).from(media).where(and(
            inArray(media.id, ids), eq(media.ownerId, actor), eq(media.status, "ready"),
            eq(media.visibility, "private"), eq(media.mime, "image/jpeg"),
            input.targetKind === "placement" ? sql`${media.storageKey} = 'ready/images/' || ${media.id}::text || '.jpg'` : undefined,
          )).orderBy(media.id).for("update");
          if (files.length !== ids.length) throw new ApiError("FORBIDDEN");
          const [used] = await tx.select({ id: expenses.id }).from(expenses).where(or(
            inArray(expenses.originalInvoiceMediaId, ids), inArray(expenses.redactedInvoiceMediaId, ids),
          )).limit(1);
          const [attached] = await tx.select({ id: catMedia.mediaId }).from(catMedia).where(inArray(catMedia.mediaId, ids)).limit(1);
          const [vetPhoto] = await tx.select({ id: veterinaryAttachments.mediaId }).from(veterinaryAttachments)
            .where(inArray(veterinaryAttachments.mediaId, ids)).limit(1);
          if (used || attached || vetPhoto) throw new ApiError("CONFLICT");
          if (input.targetKind === "placement") {
            const keys = sql`array[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::uuid[]`;
            const [privateUse] = await tx.execute<{ attached: boolean }>(sql`select exists (
              select 1 from placement_reports where media_ids && ${keys}
              union all select 1 from ownership_claims where proof_media_id = any(${keys})
              union all select 1 from professional_credentials where evidence_media_id = any(${keys})
              union all select 1 from in_kind_deliveries where evidence_media_id = any(${keys})
              union all select 1 from help_evidence where media_id = any(${keys})
              union all select 1 from mission_updates where evidence_media_ids && ${keys}
              union all select 1 from posts where media_ids && ${keys}
            ) as attached`);
            if (privateUse?.attached) throw new ApiError("CONFLICT");
          }
        }
        const [row] = await tx.insert(expenses).values({ ...input, payerId: actor, incurredAt })
          .returning({ id: expenses.id, status: expenses.reviewStatus });
        await tx.insert(auditLogs).values({ actorId: actor, action: "expense.recorded", resourceKind: "expense",
          resourceId: row!.id, requestId: ctx.requestId, changes: { hasInvoice: Boolean(input.originalInvoiceMediaId), origin: "external" } });
        return row!;
      });
      return ok(ctx, receipt, { status: 201 });
    }),
    reviewExpense: withApi<Id>(async (request, ctx) => {
      const actor = await reviewer(request);
      const id = uuid(ctx.params.id);
      const input = await parseJson(request, FundingReview);
      const result = await deps.db().transaction(async (tx) => {
        const [row] = await tx.select().from(expenses).where(eq(expenses.id, id)).for("update");
        if (!row) throw new ApiError("NOT_FOUND");
        if (row.payerId === actor) throw new ApiError("FORBIDDEN");
        if (row.reviewStatus !== "pending") throw new ApiError("CONFLICT");
        const status = input.decision === "approve" ? "approved" : "rejected";
        await tx.update(expenses).set({ reviewStatus: status, reviewedBy: actor, reviewedAt: deps.now(), reviewReason: input.reason })
          .where(eq(expenses.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "expense.reviewed", resourceKind: "expense",
          resourceId: id, requestId: ctx.requestId, changes: { status } });
        return { id, status };
      });
      return ok(ctx, result);
    }),
    invoice: withApi<Id>(async (request, ctx) => {
      const original = new URL(request.url).searchParams.get("original") === "true";
      const preview = new URL(request.url).searchParams.get("preview") === "true";
      const actor = original || preview ? await active(request) : null;
      const db = deps.db();
      const [row] = await db.select().from(expenses).where(eq(expenses.id, uuid(ctx.params.id)));
      if (!row) throw new ApiError("NOT_FOUND");
      if (original || preview) {
        if (actor !== row.payerId && !(actor && deps.reviewer(actor))) throw new ApiError("FORBIDDEN");
      } else {
        if (row.reviewStatus !== "approved") throw new ApiError("NOT_FOUND");
        if (row.targetKind !== "placement") {
          const target = FundingTarget.safeParse(row);
          if (!target.success) throw new ApiError("NOT_FOUND");
          if (target.data.targetKind === "mission") await active(request);
          await assertTarget(db, target.data);
        }
      }
      const mediaId = original ? row.originalInvoiceMediaId : row.redactedInvoiceMediaId;
      if (!mediaId) throw new ApiError("NOT_FOUND");
      const [file] = await db.select({ key: media.storageKey }).from(media).where(and(
        eq(media.id, mediaId), eq(media.status, "ready"), eq(media.visibility, "private"), eq(media.mime, "image/jpeg"),
      ));
      if (!file) throw new ApiError("NOT_FOUND");
      const bytes = await deps.readImage(file.key, 8 * 1024 * 1024);
      if (!bytes) throw new ApiError("NOT_FOUND");
      return new Response(new Uint8Array(bytes), { headers: {
        "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "x-request-id": ctx.requestId,
      } });
    }),
  };
}

export const fundingHandlers = createFundingHandlers({
  db: getDb, session: (request) => authHandlers().requireSession(request), now: () => new Date(),
  reviewer: (id) => (process.env.FINANCE_REVIEWER_IDS ?? "").split(",").some((entry) => entry.trim().toLowerCase() === id),
  readImage: (key, max) => getMediaStorage().read(key, max),
});
