import { z } from "zod";
import { Uuid } from "./common";

export const counselingPolicyVersion = "2026-11-25-v1";
export const CounselingInput = z.strictObject({
  topic: z.string().trim().min(2).max(100),
  description: z.string().trim().max(2000).optional(),
}).meta({ id: "CounselingInput" });
const version = z.number().int().nonnegative();
export const CounselingConsent = z.strictObject({
  version, policyVersion: z.literal(counselingPolicyVersion), accepted: z.literal(true),
  purpose: z.literal("animal_behavior_counseling"), channel: z.enum(["email", "phone"]),
}).meta({ id: "CounselingConsent" });
export const CounselingRevoke = z.strictObject({ version }).meta({ id: "CounselingRevoke" });
export const CounselingAssignment = z.strictObject({ version, counselorId: Uuid }).meta({ id: "CounselingAssignment" });
