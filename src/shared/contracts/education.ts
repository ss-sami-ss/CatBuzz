import { z } from "zod";
import { Uuid, Version } from "./common";

export const EducationTopic = z.enum(["food", "water", "shelter", "foster", "aftercare"]);
export const HazardCategory = z.enum(["traffic", "construction", "environment", "other"]);
const slug = z.string().min(2).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const text = (max: number) => z.string().trim().min(5).max(max);
const coarseCell = z.string().regex(/^g0\.1:-?\d{1,4}:-?\d{1,3}$/).refine((value) => {
  const [, x, y] = value.split(":").map(Number);
  return x! >= -1800 && x! < 1800 && y! >= -900 && y! < 900 && value === `g0.1:${x}:${y}`;
});

export const EducationQuery = z.strictObject({ q: z.string().trim().max(80).optional(), topic: EducationTopic.optional() });
export const PublishEducation = z.strictObject({
  slug, version: Version, topic: EducationTopic, title: text(120), body: text(12_000),
});
export const SubmitHazard = z.strictObject({
  clientReportId: Uuid, category: HazardCategory, description: text(2000),
});
export const ReviewHazard = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("publish"), version: Version, summary: text(400), cellId: coarseCell }),
  z.strictObject({ action: z.literal("dismiss"), version: Version }),
]);
