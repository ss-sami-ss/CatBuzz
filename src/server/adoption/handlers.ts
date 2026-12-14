import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { Uuid } from "@/shared/contracts/common";
import { sanitizeImage } from "../media/image";
import { EditLostFound, AdoptionApplicationInput, AdoptionDecision, AdoptionInput, AdoptionPlacementInput, AdoptionReadinessInput, ClaimInput, LostFoundInput, OwnershipDecision } from "@/shared/contracts/adoption";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { adoptionApplications, adoptionListings, adoptionReadiness, auditLogs, cats, lostFoundReports, media, ownershipClaims, placementCats, placements } from "../db/schema";
import { ApiError } from "../http/api-error";
import { getMediaStorage } from "../media/storage";
import { ok, parseJson, withApi } from "../http/respond";

async function reportPhoto(value:string | null | undefined) {
  if (!value) return value;
  const image=await sanitizeImage(Buffer.from(value.slice(value.indexOf(",")+1),"base64"),value.slice(5,value.indexOf(";")),560);
  return image.toString("base64");
}

type Params = { id: string };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export const publicCat = and(eq(cats.custody, "street"), eq(cats.lifecycle, "active"), isNull(cats.archivedAt), isNotNull(cats.publicCellId));
const listingFields = { id: adoptionListings.id, catId: adoptionListings.catId, kind: adoptionListings.kind,
  description: adoptionListings.description, createdAt: adoptionListings.createdAt };
const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" });
const applicationPlacement = sql<string | null>`(select p.id from placements p where p.application_id = ${adoptionApplications.id}
  order by p.created_at desc, p.id desc limit 1)`;

export function listOpenAdoptions(db: Db, catId?: string) {
  return db.select({ ...listingFields, catName: cats.currentName }).from(adoptionListings).innerJoin(cats, eq(cats.id, adoptionListings.catId))
    .where(and(publicCat, eq(adoptionListings.status, "open"), catId ? eq(adoptionListings.catId, catId) : undefined))
    .orderBy(desc(adoptionListings.createdAt), desc(adoptionListings.id)).limit(50);
}

export function listOwnCatApplications(db: Db, catId: string, applicantId: string) {
  return db.select({
    id: adoptionApplications.id, listingId: adoptionListings.id, kind: adoptionListings.kind,
    status: adoptionApplications.status, listingStatus: adoptionListings.status,
    decisionReason: adoptionApplications.decisionReasonPrivate,
    placementId: applicationPlacement,
  }).from(adoptionApplications).innerJoin(adoptionListings, eq(adoptionListings.id, adoptionApplications.listingId))
    .where(and(eq(adoptionListings.catId, catId), eq(adoptionApplications.applicantId, applicantId)))
    .orderBy(desc(adoptionApplications.createdAt), desc(adoptionApplications.id)).limit(50);
}

export async function findAcceptedAdoption(db: Db, catId: string, owner: string) {
  const [row] = await db.select({ id: adoptionApplications.id, kind: adoptionListings.kind, placementId: applicationPlacement })
    .from(adoptionApplications).innerJoin(adoptionListings, eq(adoptionListings.id, adoptionApplications.listingId))
    .where(and(eq(adoptionListings.catId, catId), eq(adoptionListings.createdBy, owner), eq(adoptionApplications.status, "accepted")))
    .orderBy(desc(adoptionApplications.createdAt), desc(adoptionApplications.id)).limit(1);
  return row ?? null;
}

function idFrom({ id }: Params) {
  const parsed = Uuid.safeParse(id);
  if (!parsed.success) throw new ApiError("NOT_FOUND");
  return parsed.data;
}

async function lockPublicCat(tx: Tx, id: string) {
  const [cat] = await tx.select({ creator: cats.createdBy }).from(cats).where(and(eq(cats.id, id), publicCat)).for("update");
  if (!cat) throw new ApiError("NOT_FOUND");
  return cat;
}

export function createAdoptionHandlers(db: () => Db, session: (request: Request) => Promise<SessionUser>,
  reviewer: (id: string) => boolean = () => false) {
  async function active(request: Request) {
    const actor = await session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    planPlacement: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const { fromDate, toDate } = await parseJson(request, AdoptionPlacementInput);
      const end = toDate ?? null;
      const result = await db().transaction(async (tx) => {
        const [row] = await tx.select({
          catId: adoptionListings.catId, kind: adoptionListings.kind, owner: adoptionListings.createdBy,
          applicant: adoptionApplications.applicantId,
        }).from(adoptionApplications).innerJoin(adoptionListings, eq(adoptionListings.id, adoptionApplications.listingId))
          .where(and(eq(adoptionApplications.id, id), eq(adoptionApplications.status, "accepted"), eq(adoptionListings.createdBy, actor)));
        if (!row) throw new ApiError("NOT_FOUND");
        await lockPublicCat(tx, row.catId);
        const [existing] = await tx.select({ id: placements.id, fromDate: placements.fromDate, toDate: placements.toDate })
          .from(placements).where(eq(placements.applicationId, id)).orderBy(desc(placements.createdAt), desc(placements.id)).limit(1);
        if (existing) {
          if (existing.fromDate !== fromDate || existing.toDate !== end) throw new ApiError("CONFLICT");
          return { id: existing.id, created: false };
        }
        if (fromDate < localDay.format(new Date()) || (row.kind === "foster" ? !end || end <= fromDate : end !== null)) {
          throw new ApiError("VALIDATION_FAILED");
        }
        const period = `[${fromDate},${end ?? ""})`;
        const [claim] = await tx.select({ id: ownershipClaims.id }).from(ownershipClaims).where(and(
          eq(ownershipClaims.catId, row.catId), inArray(ownershipClaims.status, ["open", "reviewing", "approved"]),
        )).limit(1);
        const [overlap] = await tx.select({ id: placementCats.catId }).from(placementCats).where(and(
          eq(placementCats.catId, row.catId), eq(placementCats.active, true), sql`${placementCats.period} && ${period}::daterange`,
        )).limit(1);
        if (claim || overlap) throw new ApiError("CONFLICT");
        const [saved] = await tx.insert(placements).values({ applicationId: id, kind: row.kind,
          caregiverId: row.applicant, requesterId: row.owner, fromDate, toDate: end }).returning({ id: placements.id });
        await tx.insert(placementCats).values({ placementId: saved!.id, catId: row.catId, period });
        await tx.insert(auditLogs).values({ actorId: actor, action: "adoption.placement_planned", resourceKind: "placement",
          resourceId: saved!.id, requestId: ctx.requestId, changes: { applicationId: id } });
        return { id: saved!.id, created: true };
      });
      return ok(ctx, { id: result.id }, { status: result.created ? 201 : 200 });
    }),
    list: withApi(async (_request, ctx) => ok(ctx, await listOpenAdoptions(db()))),
    readiness: withApi(async (request, ctx) => {
      const userId = await active(request);
      const [saved] = await db().select({ permanent: adoptionReadiness.permanent, foster: adoptionReadiness.foster,
        profile:adoptionReadiness.profile, fromDate: adoptionReadiness.fromDate, toDate: adoptionReadiness.toDate })
        .from(adoptionReadiness).where(eq(adoptionReadiness.userId, userId));
      return ok(ctx, saved ?? { permanent: false, foster: false, fromDate: null, toDate: null });
    }),
    saveReadiness: withApi(async (request, ctx) => {
      const userId = await active(request);
      const input = await parseJson(request, AdoptionReadinessInput);
      if (!input.foster && !input.permanent) {
        await db().delete(adoptionReadiness).where(eq(adoptionReadiness.userId,userId));
      } else {
        const saved={...input,profile:input.profile ?? null};
        await db().insert(adoptionReadiness).values({userId,...saved})
          .onConflictDoUpdate({target:adoptionReadiness.userId,set:saved});
      }
      return ok(ctx, input);
    }),
    create: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, AdoptionInput);
      const row = await db().transaction(async (tx) => {
        if ((await lockPublicCat(tx, input.catId)).creator !== actor) throw new ApiError("FORBIDDEN");
        const [existing] = await tx.select({ id: adoptionListings.id }).from(adoptionListings)
          .where(and(eq(adoptionListings.catId, input.catId), eq(adoptionListings.kind, input.kind), eq(adoptionListings.status, "open")));
        if (existing) throw new ApiError("CONFLICT");
        const [saved] = await tx.insert(adoptionListings).values({ ...input, createdBy: actor, status: "open" }).returning(listingFields);
        return saved;
      });
      return ok(ctx, row, { status: 201 });
    }),
    apply: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const input = await parseJson(request, AdoptionApplicationInput);
      const result = await db().transaction(async (tx) => {
        const [listing] = await tx.select().from(adoptionListings).where(eq(adoptionListings.id, id)).for("update");
        if (!listing || listing.status !== "open") throw new ApiError("NOT_FOUND");
        if (listing.createdBy === actor) throw new ApiError("FORBIDDEN");
        await lockPublicCat(tx, listing.catId);
        const [row] = await tx.insert(adoptionApplications).values({
          listingId: id, applicantId: actor, privateDetails: input,
        }).onConflictDoNothing().returning({ id: adoptionApplications.id, status: adoptionApplications.status, version: adoptionApplications.version });
        if (!row) throw new ApiError("CONFLICT");
        return row;
      });
      return ok(ctx, result, { status: 201 });
    }),
    applications: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const [listing] = await db().select().from(adoptionListings).where(eq(adoptionListings.id, id));
      if (!listing) throw new ApiError("NOT_FOUND");
      const rows = await db().select({
        id: adoptionApplications.id, status: adoptionApplications.status, version: adoptionApplications.version,
        privateDetails: adoptionApplications.privateDetails, decisionReason: adoptionApplications.decisionReasonPrivate,
      }).from(adoptionApplications).where(and(eq(adoptionApplications.listingId, id),
        listing.createdBy === actor ? undefined : eq(adoptionApplications.applicantId, actor),
      )).orderBy(desc(adoptionApplications.createdAt), desc(adoptionApplications.id)).limit(50);
      return ok(ctx, rows);
    }),
    applicationQueue: withApi(async (request, ctx) => {
      const actor = await active(request);
      const rows = await db().select({
        id: adoptionApplications.id, catId: adoptionListings.catId, version: adoptionApplications.version,
        privateDetails: adoptionApplications.privateDetails,
      }).from(adoptionApplications).innerJoin(adoptionListings, eq(adoptionApplications.listingId, adoptionListings.id))
        .innerJoin(cats, eq(adoptionListings.catId, cats.id))
        .where(and(publicCat, eq(adoptionListings.createdBy, actor), eq(adoptionListings.status, "open"),
          inArray(adoptionApplications.status, ["submitted", "reviewing"])))
        .orderBy(desc(adoptionApplications.createdAt), desc(adoptionApplications.id)).limit(50);
      return ok(ctx, rows);
    }),
    decision: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const input = await parseJson(request, AdoptionDecision);
      const result = await db().transaction(async (tx) => {
        const [candidate] = await tx.select({ listingId: adoptionApplications.listingId }).from(adoptionApplications).where(eq(adoptionApplications.id, id));
        if (!candidate) throw new ApiError("NOT_FOUND");
        const [listing] = await tx.select().from(adoptionListings).where(eq(adoptionListings.id, candidate.listingId)).for("update");
        if (!listing || listing.createdBy !== actor) throw new ApiError("NOT_FOUND");
        await lockPublicCat(tx, listing.catId);
        const [app] = await tx.select().from(adoptionApplications).where(eq(adoptionApplications.id, id)).for("update");
        if (!app || listing.status !== "open" || app.version !== input.version || !["submitted", "reviewing"].includes(app.status)) throw new ApiError("CONFLICT");
        if (input.decision === "accept") {
          const [claim] = await tx.select({ id: ownershipClaims.id }).from(ownershipClaims).where(and(
            eq(ownershipClaims.catId, listing.catId), inArray(ownershipClaims.status, ["open", "reviewing", "approved"]),
          )).limit(1);
          if (claim) throw new ApiError("CONFLICT", { message: "تا تعیین تکلیف ادعای مالکیت، پذیرش درخواست سرپرستی ممکن نیست." });
          const [accepted] = await tx.select({ id: adoptionApplications.id }).from(adoptionApplications)
            .innerJoin(adoptionListings, eq(adoptionApplications.listingId, adoptionListings.id))
            .where(and(eq(adoptionListings.catId, listing.catId), eq(adoptionApplications.status, "accepted"))).limit(1);
          if (accepted) throw new ApiError("CONFLICT");
          await tx.update(adoptionListings).set({ status: "closed", version: listing.version + 1 }).where(eq(adoptionListings.id, listing.id));
        }
        const status = input.decision === "accept" ? "accepted" : "rejected";
        await tx.update(adoptionApplications).set({ status, decisionReasonPrivate: input.reason, reviewedBy: actor, version: app.version + 1 })
          .where(eq(adoptionApplications.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "adoption.application_decided", resourceKind: "adoption_application",
          resourceId: id, requestId: ctx.requestId, changes: { status } });
        return { id, status, version: app.version + 1 };
      });
      return ok(ctx, result);
    }),
    claim: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, ClaimInput);
      const result = await db().transaction(async (tx) => {
        await lockPublicCat(tx, input.catId);
        if (input.proofMediaId) {
          const [proof] = await tx.select({ id: media.id }).from(media).where(and(
            eq(media.id, input.proofMediaId), eq(media.ownerId, actor), eq(media.status, "ready"), eq(media.visibility, "private"),
          )).for("share");
          if (!proof) throw new ApiError("FORBIDDEN");
        }
        const [row] = await tx.insert(ownershipClaims).values({
          catId: input.catId, claimantId: actor, proofMediaId: input.proofMediaId, privateNote: input.note,
        }).onConflictDoNothing().returning({ id: ownershipClaims.id, status: ownershipClaims.status, version: ownershipClaims.version });
        if (!row) throw new ApiError("CONFLICT");
        return row;
      });
      return ok(ctx, result, { status: 201 });
    }),
    claims: withApi(async (request, ctx) => {
      const actor = await active(request);
      const query = new URL(request.url).searchParams;
      const queue = query.get("review") === "1";
      const rawCat = query.get("catId");
      const catId = rawCat === null ? null : Uuid.safeParse(rawCat);
      if (catId && (!catId.success || queue)) throw new ApiError("VALIDATION_FAILED");
      const canReview = reviewer(actor);
      if (queue && !canReview) throw new ApiError("FORBIDDEN");
      const openClaims = inArray(ownershipClaims.status, ["open", "reviewing"]);
      const rows = await db().select({
        id: ownershipClaims.id, catId: ownershipClaims.catId, status: ownershipClaims.status, version: ownershipClaims.version,
        hasProof: isNotNull(ownershipClaims.proofMediaId), createdAt: ownershipClaims.createdAt,
      }).from(ownershipClaims).where(catId?.success ? and(eq(ownershipClaims.claimantId, actor), eq(ownershipClaims.catId, catId.data))
        : queue ? and(ne(ownershipClaims.claimantId, actor), openClaims)
        : canReview ? or(eq(ownershipClaims.claimantId, actor), openClaims) : eq(ownershipClaims.claimantId, actor))
        .orderBy(...(catId?.success && openClaims ? [desc(openClaims)] : []), desc(ownershipClaims.createdAt), desc(ownershipClaims.id)).limit(50);
      return ok(ctx, rows);
    }),
    claimDetail: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const [row] = await db().select().from(ownershipClaims).where(eq(ownershipClaims.id, id));
      if (!row || (row.claimantId !== actor && !reviewer(actor))) throw new ApiError("NOT_FOUND");
      return ok(ctx, { id, catId: row.catId, note: row.privateNote, status: row.status, version: row.version,
        proofUrl: row.proofMediaId ? "/api/v1/ownership-claims/" + id + "/proof" : null });
    }),
    claimProof: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const [row] = await db().select({ claimantId: ownershipClaims.claimantId, key: media.storageKey }).from(ownershipClaims)
        .innerJoin(media, eq(media.id, ownershipClaims.proofMediaId))
        .where(and(eq(ownershipClaims.id, id), eq(media.ownerId, ownershipClaims.claimantId), eq(media.status, "ready"),
          eq(media.visibility, "private"), eq(media.mime, "image/jpeg")));
      if (!row || (row.claimantId !== actor && !reviewer(actor))) throw new ApiError("NOT_FOUND");
      const bytes = await getMediaStorage().read(row.key, 8 * 1024 * 1024);
      if (!bytes) throw new ApiError("NOT_FOUND");
      await db().insert(auditLogs).values({ actorId: actor, action: "ownership.proof_accessed", resourceKind: "ownership_claim",
        resourceId: id, requestId: ctx.requestId, changes: {} });
      return new Response(new Uint8Array(bytes), { headers: {
        "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "x-request-id": ctx.requestId,
      } });
    }),
    decideClaim: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const input = await parseJson(request, OwnershipDecision);
      const result = await db().transaction(async (tx) => {
        const [claim] = await tx.select().from(ownershipClaims).where(eq(ownershipClaims.id, id));
        if (!claim || (input.decision === "withdraw" ? claim.claimantId !== actor : !reviewer(actor) || claim.claimantId === actor)) {
          throw new ApiError("NOT_FOUND");
        }
        await tx.select({ id: cats.id }).from(cats).where(eq(cats.id, claim.catId)).for("update");
        const status = input.decision === "withdraw" ? "withdrawn" : input.decision === "approve" ? "approved" : "rejected";
        const [saved] = await tx.update(ownershipClaims).set({ status, version: input.version + 1,
          reviewedBy: input.decision === "withdraw" ? null : actor,
        }).where(and(eq(ownershipClaims.id, id), eq(ownershipClaims.version, input.version),
          inArray(ownershipClaims.status, ["open", "reviewing"]),
        )).returning({ id: ownershipClaims.id, status: ownershipClaims.status, version: ownershipClaims.version });
        if (!saved) throw new ApiError("CONFLICT");
        await tx.insert(auditLogs).values({ actorId: actor, action: "ownership.claim_decided", resourceKind: "ownership_claim",
          resourceId: id, requestId: ctx.requestId, changes: { status } });
        return saved;
      });
      return ok(ctx, result);
    }),
    lostFound: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, LostFoundInput);
      const photo=await reportPhoto(input.photo);
      const lastSeenAt = input.lastSeenAt ? new Date(input.lastSeenAt) : undefined;
      if (lastSeenAt && lastSeenAt > new Date()) throw new ApiError("VALIDATION_FAILED");
      const [saved] = await db().transaction(async (tx) => {
        if (input.catId) {
          const [cat] = await tx.select({ id: cats.id }).from(cats).where(and(eq(cats.id, input.catId), isNull(cats.archivedAt),
            or(eq(cats.custody, "street"), eq(cats.ownerUserId, actor)),
          )).for("share");
          if (!cat) throw new ApiError("NOT_FOUND");
        }
        return tx.insert(lostFoundReports).values({ ...input, photo, lastSeenAt, reporterId: actor })
          .returning({ id: lostFoundReports.id, status: lostFoundReports.status });
      });
      return ok(ctx, saved, { status: 201 });
    }),
    editLostFound: withApi<Params>(async(request,ctx)=>{
      const actor=await active(request);
      const id=idFrom(ctx.params);
      const input=await parseJson(request,EditLostFound);
      const lastSeenAt=input.lastSeenAt?new Date(input.lastSeenAt):null;
      if(lastSeenAt && lastSeenAt>new Date()) throw new ApiError("VALIDATION_FAILED");
      const photo=await reportPhoto(input.photo);
      await db().transaction(async tx=>{
        const [current]=await tx.select({version:lostFoundReports.version}).from(lostFoundReports)
          .where(and(eq(lostFoundReports.id,id),eq(lostFoundReports.reporterId,actor))).for("update");
        if(!current) throw new ApiError("NOT_FOUND");
        if(current.version!==input.version) throw new ApiError("CONFLICT");
        if(input.catId){
          const [cat]=await tx.select({id:cats.id}).from(cats).where(and(eq(cats.id,input.catId),isNull(cats.archivedAt),
            or(eq(cats.custody,"street"),eq(cats.ownerUserId,actor)))).for("share");
          if(!cat) throw new ApiError("NOT_FOUND");
        }
        await tx.update(lostFoundReports).set({...input,notice:input.notice??null,catId:input.catId??null,
          photo,lastSeenAt,version:input.version+1}).where(eq(lostFoundReports.id,id));
      });
      return ok(ctx,{id});
    }),
    deleteLostFound: withApi<Params>(async(request,ctx)=>{
      const actor=await active(request);
      const id=idFrom(ctx.params);
      const [deleted]=await db().delete(lostFoundReports).where(and(eq(lostFoundReports.id,id),eq(lostFoundReports.reporterId,actor)))
        .returning({id:lostFoundReports.id});
      if(!deleted) throw new ApiError("NOT_FOUND");
      return ok(ctx,deleted);
    }),
    ownLostFound: withApi(async (request, ctx) => {
      const actor = await active(request);
      const rows = await db().select({ id: lostFoundReports.id, type: lostFoundReports.type, status: lostFoundReports.status,
        notice:lostFoundReports.notice,photo:lostFoundReports.photo,catId:lostFoundReports.catId,version:lostFoundReports.version,
        description: lostFoundReports.description, lastSeenAt: lostFoundReports.lastSeenAt, createdAt: lostFoundReports.createdAt,
      }).from(lostFoundReports).where(eq(lostFoundReports.reporterId, actor))
        .orderBy(desc(lostFoundReports.createdAt), desc(lostFoundReports.id));
      return ok(ctx, rows);
    }),
  };
}

export const adoptionHandlers = createAdoptionHandlers(getDb, (request) => authHandlers().requireSession(request),
  (id) => (process.env.OWNERSHIP_REVIEWER_IDS ?? "").split(",").some((value) => value.trim().toLowerCase() === id));
