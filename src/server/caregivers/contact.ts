import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import { z } from "zod";
import { Uuid } from "@/shared/contracts/common";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, contactGrants, placements, userPrivate, users } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, withApi } from "../http/respond";

export const PlacementContactInput = z.union([
  z.strictObject({ scope: z.literal("phone"), allowed: z.boolean() }),
  z.strictObject({ scope: z.literal("address"), allowed: z.literal(true), address: z.string().trim().min(5).max(300) }),
  z.strictObject({ scope: z.literal("address"), allowed: z.literal(false) }),
]);

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Params = { id: string };
const grace = 7 * 86_400_000;

async function parties(tx: Tx, id: string, actor: string, now: Date) {
  const [row] = await tx.select().from(placements).where(eq(placements.id, id)).for("update");
  if (!row || (row.requesterId !== actor && row.caregiverId !== actor)) throw new ApiError("NOT_FOUND");
  const other = row.requesterId === actor ? row.caregiverId : row.requesterId;
  if (row.status === "cancelled") throw new ApiError("NOT_FOUND");
  if (row.endedAt && row.endedAt.getTime() + grace <= now.getTime()) throw new ApiError("NOT_FOUND");
  return { row, other };
}

export function createPlacementContactHandlers(db: () => Db, session: (request: Request) => Promise<SessionUser>, clock: () => Date) {
  async function active(request: Request) {
    const actor = await session(request);
    if (actor.status !== "active") throw new ApiError("FORBIDDEN");
    return actor.userId;
  }

  return {
    change: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const input = await parseJson(request, PlacementContactInput);
      return db().transaction(async (tx) => {
        const now = clock();
        const { row, other } = await parties(tx, id.data, actor, now);
        const addressSharer = row.mode === "home_visit" ? row.requesterId : row.caregiverId;
        if (input.scope === "address" && addressSharer !== actor) throw new ApiError("FORBIDDEN");
        if (input.allowed && row.status === "ended") throw new ApiError("CONFLICT");
        if (input.scope === "phone" && input.allowed) {
          const [profile] = await tx.select({ phone: userPrivate.verifiedPhone }).from(userPrivate)
            .where(eq(userPrivate.userId, actor)).for("share");
          if (!profile?.phone) throw new ApiError("VALIDATION_FAILED");
        }
        const validTo = row.toDate ? new Date(Date.parse(row.toDate + "T00:00:00+03:30") + grace) : null;
        if (input.allowed && validTo && validTo <= now) throw new ApiError("CONFLICT");
        const scope = and(eq(contactGrants.resourceKind, "placement"), eq(contactGrants.resourceId, row.id),
          eq(contactGrants.subjectUserId, actor), eq(contactGrants.granteeId, other), eq(contactGrants.scope, input.scope),
          isNull(contactGrants.revokedAt));
        await tx.update(contactGrants).set({ revokedAt: now, addressPrivate: null }).where(scope);
        if (input.allowed) await tx.insert(contactGrants).values({
          granteeId: other, subjectUserId: actor, resourceKind: "placement", resourceId: row.id,
          scope: input.scope, validFrom: now,
          validTo,
          addressPrivate: input.scope === "address" ? input.address : null,
        });
        await tx.insert(auditLogs).values({ actorId: actor, action: input.allowed ? "placement.contact_granted" : "placement.contact_revoked",
          resourceKind: "placement", resourceId: row.id, requestId: ctx.requestId, changes: { scope: input.scope } });
        return ok(ctx, { scope: input.scope, allowed: input.allowed });
      });
    }),
    get: withApi<Params>(async (request, ctx) => {
      const actor = await active(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      return db().transaction(async (tx) => {
        const now = clock();
        const { row, other } = await parties(tx, id.data, actor, now);
        const [account] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, other), eq(users.status, "active"))).for("share");
        if (!account) throw new ApiError("NOT_FOUND");
        const grants = await tx.select({ scope: contactGrants.scope, address: contactGrants.addressPrivate }).from(contactGrants)
          .where(and(eq(contactGrants.resourceKind, "placement"), eq(contactGrants.resourceId, row.id),
            eq(contactGrants.granteeId, actor), eq(contactGrants.subjectUserId, other),
            lte(contactGrants.validFrom, now), isNull(contactGrants.revokedAt),
            // Older grants can have no explicit end date; the placement status still limits access.
            or(isNull(contactGrants.validTo), gt(contactGrants.validTo, now)),
          ));
        let phone: string | null = null;
        const address = grants.find((grant) => grant.scope === "address")?.address ?? null;
        if (grants.some((grant) => grant.scope === "phone")) {
          const [profile] = await tx.select({ phone: userPrivate.verifiedPhone }).from(userPrivate).where(eq(userPrivate.userId, other)).for("share");
          phone = profile?.phone ?? null;
        }
        if (phone || address) await tx.insert(auditLogs).values({ actorId: actor, action: "placement.contact_read",
          resourceKind: "placement", resourceId: row.id, requestId: ctx.requestId, changes: { phone: Boolean(phone), address: Boolean(address) } });
        return ok(ctx, { phone, address });
      });
    }),
  };
}

export const placementContactHandlers = createPlacementContactHandlers(getDb, (request) => authHandlers().requireSession(request), () => new Date());
