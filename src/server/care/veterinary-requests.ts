import { and, desc, ne, eq, sql, isNotNull, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { Uuid } from "@/shared/contracts/common";
import { MAX_IMAGE_BYTES } from "@/shared/contracts/uploads";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { requireProfessionalCredential } from "../auth/access-policy";
import { publicFilter } from "../cats/cat-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, catMedia, cats, expenses, media, users, veterinaryAttachments, veterinaryOffers, veterinaryRequests, veterinaryResults } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, withApi } from "../http/respond";
import { getMediaStorage, type MediaStorage } from "../media/storage";

const Create = z.strictObject({
  subject: z.string().trim().min(2).max(100),
  description: z.string().trim().min(2).max(2000),
  visit: z.strictObject({
    place: z.enum(["home","neighborhood"]),
    area: z.string().trim().min(2).max(80),
    window: z.string().trim().min(3).max(100),
    meetingPoint: z.string().trim().min(5).max(350),
  }).optional(),
  catId: Uuid.optional(),
  mediaIds: z.array(Uuid).max(4).default([]),
});
const Offer = z.strictObject({ volunteer: z.literal(true).optional(), message: z.string().trim().min(2).max(600) });
const Accept = z.strictObject({ offerId: Uuid, version: z.number().int().nonnegative() });
const Result = z.strictObject({ note: z.string().trim().min(2).max(4000), version: z.number().int().nonnegative() });

function visitFilter(request:Request){
  const mode=new URL(request.url).searchParams.get("mode");
  if(mode==="online")return isNull(veterinaryRequests.visitPlace);
  if(mode==="in-person")return isNotNull(veterinaryRequests.visitPlace);
  return undefined;
}

function requestId(raw: string) {
  const parsed = Uuid.safeParse(raw);
  if (!parsed.success) throw new ApiError("NOT_FOUND");
  return parsed.data;
}

export function createVeterinaryHandlers(database: () => Db, sessionFor: (request: Request) => Promise<SessionUser>, now: () => Date,
  storage: () => Pick<MediaStorage, "read"> = getMediaStorage) {
  async function activeActor(request: Request) {
    const actor = await sessionFor(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    mine: withApi(async (request, ctx) => {
      const actor = await activeActor(request);
      const db = database();
      const mode=visitFilter(request);
      const rows = await db.select({
        id: veterinaryRequests.id, subject: veterinaryRequests.subject,
        createdAt:veterinaryRequests.createdAt,
        completed:veterinaryResults.requestId,
        offered:sql<boolean>`exists (select 1 from ${veterinaryOffers} where ${veterinaryOffers.requestId} = ${veterinaryRequests.id})`,
        place: veterinaryRequests.visitPlace,
        requesterId: veterinaryRequests.requesterId, acceptedVeterinarianId: veterinaryRequests.acceptedVeterinarianId,
      }).from(veterinaryRequests)
        .leftJoin(veterinaryResults,eq(veterinaryResults.requestId,veterinaryRequests.id))
        .where(and(mode,or(eq(veterinaryRequests.requesterId, actor), eq(veterinaryRequests.acceptedVeterinarianId, actor))))
        .orderBy(desc(veterinaryRequests.createdAt), desc(veterinaryRequests.id)).limit(50);
      const summary=(row:typeof rows[number])=>({
        id:row.id,subject:row.subject,...(row.place && {place:row.place}),
        ...(mode && {
          createdAt:row.createdAt,role:row.requesterId===actor?"requester":"veterinarian",
          status:row.completed?"completed":row.acceptedVeterinarianId?"in_progress":row.offered?"offered":"waiting",
        }),
      });
      if (rows.some((row) => row.requesterId !== actor)) {
        try {
          await requireProfessionalCredential(db, actor, "veterinarian", now());
        } catch (error) {
          if (!(error instanceof ApiError) || error.code !== "FORBIDDEN") throw error;
          return ok(ctx, rows.filter((row) => row.requesterId === actor).map(summary));
        }
      }
      return ok(ctx, rows.map(summary));
    }),
    create: withApi(async (request, ctx) => {
      const requesterId = await activeActor(request);
      const input = await parseJson(request, Create);
      const result = await database().transaction(async (tx) => {
        if (input.catId) {
          const [cat] = await tx.select({ id: cats.id }).from(cats).where(and(
            eq(cats.id, input.catId), isNull(cats.archivedAt), eq(cats.lifecycle, "active"),
            or(publicFilter, eq(cats.ownerUserId, requesterId)),
          )).for("share");
          if (!cat) throw new ApiError("NOT_FOUND");
        }
        const mediaIds = [...new Set(input.mediaIds.map((id) => id.toLowerCase()))];
        if (mediaIds.length) {
          const files = await tx.select({ id: media.id }).from(media).where(and(
            inArray(media.id, mediaIds), eq(media.ownerId, requesterId), eq(media.status, "ready"),
            eq(media.visibility, "private"), eq(media.mime, "image/jpeg"),
          )).orderBy(media.id).for("update");
          if (files.length !== mediaIds.length) throw new ApiError("FORBIDDEN");
          const [catPhoto] = await tx.select({ id: catMedia.mediaId }).from(catMedia).where(inArray(catMedia.mediaId, mediaIds)).limit(1);
          const [invoice] = await tx.select({ id: expenses.id }).from(expenses).where(or(
            inArray(expenses.originalInvoiceMediaId, mediaIds), inArray(expenses.redactedInvoiceMediaId, mediaIds),
          )).limit(1);
          const [existing] = await tx.select({ id: veterinaryAttachments.mediaId }).from(veterinaryAttachments)
            .where(inArray(veterinaryAttachments.mediaId, mediaIds)).limit(1);
          if (catPhoto || invoice || existing) throw new ApiError("CONFLICT");
        }
        const [row] = await tx.insert(veterinaryRequests).values({
          visitPlace: input.visit?.place, visitArea: input.visit?.area,
          visitWindow: input.visit?.window, privateMeetingPoint: input.visit?.meetingPoint,
          requesterId, subject: input.subject, privateDescription: input.description, catId: input.catId,
        }).returning();
        if (mediaIds.length) await tx.insert(veterinaryAttachments).values(mediaIds.map((mediaId) => ({ mediaId, requestId: row!.id })));
        return { id: row!.id, version: row!.version };
      });
      return ok(ctx, result, { status: 201 });
    }),

    queue: withApi(async (request, ctx) => {
      const actor = await activeActor(request);
      const db = database();
      await requireProfessionalCredential(db, actor, "veterinarian", now());
      const rows = await db.select({ id: veterinaryRequests.id, subject: veterinaryRequests.subject, createdAt: veterinaryRequests.createdAt,
        place: veterinaryRequests.visitPlace, area: veterinaryRequests.visitArea, window: veterinaryRequests.visitWindow })
        .from(veterinaryRequests).where(and(visitFilter(request),isNull(veterinaryRequests.acceptedVeterinarianId),ne(veterinaryRequests.requesterId,actor)))
        .orderBy(desc(veterinaryRequests.createdAt), desc(veterinaryRequests.id)).limit(50);
      return ok(ctx, rows);
    }),

    detail: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await activeActor(request);
      const db = database();
      const id = requestId(ctx.params.id);
      const [row] = await db.select().from(veterinaryRequests).where(eq(veterinaryRequests.id, id));
      if (!row || (row.requesterId !== actor && row.acceptedVeterinarianId !== actor)) throw new ApiError("NOT_FOUND");
      if (row.requesterId !== actor) await requireProfessionalCredential(db, actor, "veterinarian", now());
      const offers = row.requesterId === actor ? await db.select({
        id: veterinaryOffers.id, veterinarianId: veterinaryOffers.veterinarianId, message: veterinaryOffers.message, veterinarianName: users.username,
      }).from(veterinaryOffers).innerJoin(users, eq(users.id, veterinaryOffers.veterinarianId)).where(eq(veterinaryOffers.requestId, id))
        .orderBy(desc(veterinaryOffers.createdAt), desc(veterinaryOffers.id)).limit(50) : [];
      const [accepted] = row.visitPlace && row.acceptedVeterinarianId ? await db.select({message:veterinaryOffers.message})
        .from(veterinaryOffers).where(and(eq(veterinaryOffers.requestId,id),eq(veterinaryOffers.veterinarianId,row.acceptedVeterinarianId))) : [];
      const [result] = await db.select({
        note: veterinaryResults.note, veterinarianName: veterinaryResults.veterinarianName, createdAt: veterinaryResults.createdAt,
      }).from(veterinaryResults).where(eq(veterinaryResults.requestId, id));
      const attachments = await db.select({ id: veterinaryAttachments.mediaId }).from(veterinaryAttachments)
        .where(eq(veterinaryAttachments.requestId, id)).orderBy(veterinaryAttachments.mediaId).limit(4);
      return ok(ctx, { id, subject: row.subject, description: row.privateDescription, catId: row.catId,
        place: row.visitPlace, area: row.visitArea, window: row.visitWindow,
        acceptedMessage: accepted?.message,
        meetingPoint: row.requesterId === actor || !result ? row.privateMeetingPoint : null,
        version: row.version, acceptedVeterinarianId: row.acceptedVeterinarianId, offers,
        role: row.requesterId === actor ? "requester" : "veterinarian",
        attachmentUrls: attachments.map((entry) => `/api/v1/veterinary-requests/${id}/images/${entry.id}`),
        result: result ? { ...result, credentialVerifiedAtSubmission: true } : null });
    }),

    image: withApi<{ id: string; mediaId: string }>(async (request, ctx) => {
      const actor = await activeActor(request);
      const id = requestId(ctx.params.id);
      const mediaId = requestId(ctx.params.mediaId);
      const db = database();
      const [row] = await db.select({ key: media.storageKey, requesterId: veterinaryRequests.requesterId })
        .from(veterinaryAttachments).innerJoin(veterinaryRequests, eq(veterinaryRequests.id, veterinaryAttachments.requestId))
        .innerJoin(media, eq(media.id, veterinaryAttachments.mediaId)).where(and(
          eq(veterinaryAttachments.requestId, id), eq(media.id, mediaId), eq(media.ownerId, veterinaryRequests.requesterId),
          eq(media.status, "ready"), eq(media.visibility, "private"), eq(media.mime, "image/jpeg"),
          or(eq(veterinaryRequests.requesterId, actor), eq(veterinaryRequests.acceptedVeterinarianId, actor)),
        ));
      if (!row) throw new ApiError("NOT_FOUND");
      if (row.requesterId !== actor) await requireProfessionalCredential(db, actor, "veterinarian", now());
      const bytes = await storage().read(row.key, MAX_IMAGE_BYTES);
      if (!bytes) throw new ApiError("NOT_FOUND");
      return new Response(new Uint8Array(bytes), { headers: {
        "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "x-request-id": ctx.requestId,
      } });
    }),

    offer: withApi<{ id: string }>(async (request, ctx) => {
      const veterinarianId = await activeActor(request);
      const id = requestId(ctx.params.id);
      const { message, volunteer } = await parseJson(request, Offer);
      const result = await database().transaction(async (tx) => {
        const [row] = await tx.select().from(veterinaryRequests).where(eq(veterinaryRequests.id, id)).for("update");
        if (!row) throw new ApiError("NOT_FOUND");
        if (row.requesterId === veterinarianId) throw new ApiError("FORBIDDEN");
        if (row.visitPlace && !volunteer) throw new ApiError("VALIDATION_FAILED");
        if (row.acceptedVeterinarianId) throw new ApiError("CONFLICT");
        await requireProfessionalCredential(tx, veterinarianId, "veterinarian", now());
        const [offer] = await tx.insert(veterinaryOffers).values({ requestId: id, veterinarianId, message })
          .onConflictDoNothing().returning({ id: veterinaryOffers.id });
        if (!offer) throw new ApiError("CONFLICT");
        return offer;
      });
      return ok(ctx, result, { status: 201 });
    }),

    accept: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await activeActor(request);
      const id = requestId(ctx.params.id);
      const { offerId, version } = await parseJson(request, Accept);
      const result = await database().transaction(async (tx) => {
        const [row] = await tx.select().from(veterinaryRequests).where(eq(veterinaryRequests.id, id)).for("update");
        if (!row || row.requesterId !== actor) throw new ApiError("NOT_FOUND");
        if (row.version !== version || row.acceptedVeterinarianId) throw new ApiError("CONFLICT");
        const [offer] = await tx.select().from(veterinaryOffers).where(and(eq(veterinaryOffers.id, offerId), eq(veterinaryOffers.requestId, id)));
        if (!offer) throw new ApiError("NOT_FOUND");
        await requireProfessionalCredential(tx, offer.veterinarianId, "veterinarian", now());
        const acceptedVeterinarianId = offer.veterinarianId;
        await tx.update(veterinaryRequests).set({ acceptedVeterinarianId, version: version + 1 }).where(eq(veterinaryRequests.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "veterinary.offer_accepted", resourceKind: "veterinary_request",
          resourceId: id, requestId: ctx.requestId, changes: { offerId } });
        return { id, acceptedVeterinarianId, version: version + 1 };
      });
      return ok(ctx, result);
    }),

    recordResult: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await activeActor(request);
      const id = requestId(ctx.params.id);
      const { note, version } = await parseJson(request, Result);
      const result = await database().transaction(async (tx) => {
        const [row] = await tx.select({ veterinarianId: veterinaryRequests.acceptedVeterinarianId, version: veterinaryRequests.version })
          .from(veterinaryRequests).where(eq(veterinaryRequests.id, id)).for("update");
        if (!row || row.veterinarianId !== actor) throw new ApiError("NOT_FOUND");
        if (row.version !== version) throw new ApiError("CONFLICT");
        const submittedAt = now();
        const credentialId = await requireProfessionalCredential(tx, actor, "veterinarian", submittedAt);
        const [veterinarian] = await tx.select({ name: users.username }).from(users).where(eq(users.id, actor));
        const [saved] = await tx.insert(veterinaryResults).values({
          requestId: id, veterinarianId: actor, credentialId, veterinarianName: veterinarian?.name, note, createdAt: submittedAt,
        }).onConflictDoNothing().returning({ requestId: veterinaryResults.requestId });
        if (!saved) throw new ApiError("CONFLICT");
        await tx.update(veterinaryRequests).set({ version: version + 1 }).where(eq(veterinaryRequests.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "veterinary.result_recorded", resourceKind: "veterinary_request",
          resourceId: id, requestId: ctx.requestId, changes: { version: version + 1 } });
        return { id, version: version + 1 };
      });
      return ok(ctx, result, { status: 201 });
    }),
  };
}

export const veterinaryHandlers = createVeterinaryHandlers(getDb, (request) => authHandlers().requireSession(request), () => new Date());
