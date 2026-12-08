import { z } from "zod";
import { IsoDateTime, Uuid } from "./common";

export const AdoptionReadinessInput = z.strictObject({
  permanent: z.boolean(),
  foster: z.boolean(),
  fromDate: z.iso.date().nullable(),
  toDate: z.iso.date().nullable(),
}).refine(({ permanent, foster, fromDate, toDate }) => foster
  ? !permanent && fromDate !== null && toDate !== null && fromDate <= toDate
  : fromDate === null && toDate === null);

export const AdoptionInput = z.strictObject({
  catId: Uuid, kind: z.enum(["permanent", "foster"]), description: z.string().trim().max(600).optional(),
});
export const AdoptionApplicationInput = z.strictObject({ note: z.string().trim().min(2).max(1000) });
export const AdoptionDecision = z.strictObject({
  version: z.number().int().nonnegative(), decision: z.enum(["accept", "reject"]), reason: z.string().trim().min(2).max(500),
});
export const AdoptionPlacementInput = z.strictObject({
  fromDate: z.iso.date(), toDate: z.iso.date().optional(),
}).meta({ id: "AdoptionPlacementInput" });
export const ClaimInput = z.strictObject({
  catId: Uuid, proofMediaId: Uuid.optional(), note: z.string().trim().min(2).max(1000),
});
export const LostFoundInput = z.strictObject({
  type: z.enum(["lost", "found"]), catId: Uuid.optional(),
  description: z.string().trim().min(2).max(800), lastSeenAt: IsoDateTime.optional(),
});

export const OwnershipDecision = z.strictObject({
  version: z.number().int().nonnegative(),
  decision: z.enum(["approve", "reject", "withdraw"]),
});
