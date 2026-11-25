import { z } from "zod";
import { Uuid } from "./common";

export const MergeRequest = z.strictObject({ candidateId: Uuid, reason: z.string().trim().min(1).max(500) }).meta({ id: "MergeRequest" });
export const MergeReceipt = z.object({ id: Uuid, status: z.literal("open") }).meta({ id: "MergeReceipt" });
export const SimilarCat = z.object({ id: Uuid, name: z.string().nullable(), areaLabel: z.string().nullable() }).meta({ id: "SimilarCat" });
export const MergeReviewEntry = z.object({
  id: Uuid,
  catId: Uuid,
  candidateId: Uuid,
  reason: z.string().nullable(),
}).meta({ id: "MergeReviewEntry" });
export const MergeDecision = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("approve"), canonicalId: Uuid, reason: z.string().trim().min(1).max(500) }),
  z.strictObject({ decision: z.literal("reject"), reason: z.string().trim().min(1).max(500) }),
]).meta({ id: "MergeDecision" });
export const MergeDecisionReceipt = z.object({
  id: Uuid,
  status: z.enum(["actioned", "dismissed"]),
  canonicalId: Uuid.nullable(),
}).meta({ id: "MergeDecisionReceipt" });
