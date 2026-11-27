import { z } from "zod";
import { Uuid, Version } from "./common";

export const PlacementHandover = z.strictObject({ version: Version });
export const DailyPlacementReport = z.strictObject({
  note: z.string().trim().max(1000).optional(),
  checklist: z.strictObject({ food: z.boolean(), water: z.boolean(), litter: z.boolean(), medication: z.boolean() }),
  mediaIds: z.array(Uuid).max(4).default([]),
});
export const PlacementEnd = z.strictObject({
  version: Version, outcome: z.enum(["returned", "adopted", "transferred", "terminated_early"]),
  reason: z.enum(["welfare", "availability", "mutual_agreement", "other"]).optional(),
}).refine(({ outcome, reason }) => (outcome === "terminated_early") === Boolean(reason), { path: ["reason"] });

export const PlacementReview = z.strictObject({
  rating: z.number().int().min(1).max(5), body: z.string().trim().max(750).optional(),
});
