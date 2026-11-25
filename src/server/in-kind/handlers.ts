import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { Uuid } from "@/shared/contracts/common";
import { InKindDelivery, InKindInput, MotherRelationship } from "@/shared/contracts/in-kind";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, catRelationships, cats, colonies, idempotencyKeys, inKindDeliveries, inKindPledges, media, missions, users } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, withApi } from "../http/respond";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Params = { id: string };

function idFrom({ id }: Params) {
  const result = Uuid.safeParse(id);
  if (!result.success) throw new ApiError("NOT_FOUND");
  return result.data.toLowerCase();
}

async function recipient(tx: Tx, kind: string, id: string, actor: string) {
  const [target] = kind === "cat"
    ? await tx.select({ owner: cats.ownerUserId, creator: cats.createdBy }).from(cats).where(and(
      eq(cats.id, id), isNull(cats.archivedAt), eq(cats.lifecycle, "active"),
      or(eq(cats.custody, "street"), eq(cats.ownerUserId, actor)),
    )).for("share")
    : kind === "colony"
      ? await tx.select({ creator: colonies.createdBy, owner: colonies.createdBy }).from(colonies)
        .where(and(eq(colonies.id, id), isNull(colonies.archivedAt))).for("share")
      : await tx.select({ creator: missions.createdBy, owner: missions.createdBy }).from(missions)
        .where(eq(missions.id, id)).for("share");
  if (!target || !["cat", "colony", "mission"].includes(kind)) throw new ApiError("NOT_FOUND");
  return target.owner ?? target.creator;
}

export function createInKindHandlers(db: () => Db, session: (request: Request) => Promise<SessionUser>) {
  async function active(request: Request) {
    const actor = await session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    list: withApi(async (request, ctx) => {
      const actor = await active(request);
      return ok(ctx, await db().select().from(inKindPledges).where(eq(inKindPledges.donorId, actor))
        .orderBy(desc(inKindPledges.createdAt), desc(inKindPledges.id)).limit(50));
    }),
    pledge: withApi(async (request, ctx) => {
      const actor = await active(request);
      const input = await parseJson(request, InKindInput);
      const key = request.headers.get("idempotency-key");
      if (!key || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw new ApiError("BAD_REQUEST");
      const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      const now = new Date();
      const data = await db().transaction(async (tx) => {
        await tx.select({ id: users.id }).from(users).where(eq(users.id, actor)).for("no key update");
        const endpoint = "/in-kind-pledges";
        const scope = and(eq(idempotencyKeys.actorId, actor), eq(idempotencyKeys.endpoint, endpoint), eq(idempotencyKeys.key, key));
        const [prior] = await tx.select().from(idempotencyKeys).where(scope);
        if (prior && prior.expiresAt > now) {
          if (prior.requestHash !== hash) throw new ApiError("IDEMPOTENCY_KEY_REUSED");
          return prior.responseBody;
        }
        if (prior) await tx.delete(idempotencyKeys).where(scope);
        const receiver = await recipient(tx, input.targetKind, input.targetId, actor);
        if (receiver === actor) throw new ApiError("FORBIDDEN");
        const [created] = await tx.insert(inKindPledges).values({ ...input, donorId: actor }).returning();
        await tx.insert(idempotencyKeys).values({
          actorId: actor, endpoint, key, requestHash: hash, responseStatus: 201, responseBody: created!,
          expiresAt: new Date(now.getTime() + 86_400_000),
        });
        return created;
      });
      return ok(ctx, data, { status: 201 });
    }),
    deliver: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = idFrom(ctx.params);
      const { evidenceMediaId } = await parseJson(request, InKindDelivery);
      const result = await db().transaction(async (tx) => {
        const [pledge] = await tx.select().from(inKindPledges).where(eq(inKindPledges.id, id)).for("update");
        if (!pledge) throw new ApiError("NOT_FOUND");
        if (pledge.donorId === actor || await recipient(tx, pledge.targetKind, pledge.targetId, actor) !== actor) throw new ApiError("FORBIDDEN");
        if (pledge.status === "delivered") {
          const [existing] = await tx.select().from(inKindDeliveries).where(eq(inKindDeliveries.pledgeId, id));
          if (!existing || existing.receiverId !== actor || existing.evidenceMediaId !== (evidenceMediaId?.toLowerCase() ?? null)) throw new ApiError("CONFLICT");
          return existing;
        }
        if (pledge.status !== "pledged") throw new ApiError("CONFLICT");
        if (evidenceMediaId) {
          const [proof] = await tx.select({ id: media.id }).from(media).where(and(eq(media.id, evidenceMediaId),
            eq(media.ownerId, actor), eq(media.status, "ready"), eq(media.visibility, "private"))).for("share");
          if (!proof) throw new ApiError("FORBIDDEN");
        }
        const [delivery] = await tx.insert(inKindDeliveries).values({
          pledgeId: id, receiverId: actor, quantity: pledge.quantity, evidenceMediaId, receivedAt: new Date(),
        }).returning();
        await tx.update(inKindPledges).set({ status: "delivered" }).where(eq(inKindPledges.id, id));
        await tx.insert(auditLogs).values({ actorId: actor, action: "in_kind.delivered", resourceKind: "in_kind_pledge",
          resourceId: id, requestId: ctx.requestId, changes: { deliveryId: delivery!.id } });
        return delivery!;
      });
      return ok(ctx, { id: result.id, pledgeId: id, quantity: result.quantity, receivedAt: result.receivedAt });
    }),
    relationship: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const motherId = idFrom(ctx.params);
      const { childCatId } = await parseJson(request, MotherRelationship);
      const childId = childCatId.toLowerCase();
      if (motherId === childId) throw new ApiError("VALIDATION_FAILED");
      const result = await db().transaction(async (tx) => {
        const pair = await tx.select({ id: cats.id }).from(cats).where(and(inArray(cats.id, [motherId, childId]),
          isNull(cats.archivedAt), eq(cats.lifecycle, "active"), or(eq(cats.custody, "street"), eq(cats.ownerUserId, actor)),
        )).orderBy(cats.id).for("update");
        if (pair.length !== 2) throw new ApiError("NOT_FOUND");
        const [reverse] = await tx.select({ id: catRelationships.id }).from(catRelationships).where(and(
          eq(catRelationships.fromCatId, childId), eq(catRelationships.toCatId, motherId), eq(catRelationships.type, "mother_of"),
        ));
        if (reverse) throw new ApiError("CONFLICT");
        const [created] = await tx.insert(catRelationships).values({
          fromCatId: motherId, toCatId: childId, createdBy: actor, type: "mother_of",
        }).onConflictDoNothing({ target: [catRelationships.fromCatId, catRelationships.toCatId, catRelationships.type] }).returning({
          id: catRelationships.id, status: catRelationships.status,
        });
        if (!created) throw new ApiError("CONFLICT");
        return created;
      });
      return ok(ctx, result, { status: 201 });
    }),
  };
}

export const inKindHandlers = createInKindHandlers(getDb, (request) => authHandlers().requireSession(request));
