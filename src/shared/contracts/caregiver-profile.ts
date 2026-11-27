import { z } from "zod";
import { CareMode, Pricing, ServiceKind } from "./caregivers";

export const CaregiverInput = z.strictObject({
  version: z.number().int().nonnegative().optional(),
  serviceKinds: z.array(ServiceKind).min(1).max(2), modes: z.array(CareMode).min(1).max(2),
  publicCellId: z.string().regex(/^g0\.01:-?\d{1,5}:-?\d{1,5}$/),
  publicAreaLabel: z.string().trim().min(2).max(80),
  capacity: z.number().int().min(1).max(10),
  pricing: Pricing,
  home: z.strictObject({ otherPets: z.boolean(), children: z.boolean(), postOpCare: z.boolean(),
    medication: z.array(z.enum(["oral", "injection", "topical"])).max(3) }),
});
export const CaregiverVersion = z.strictObject({ version: z.number().int().nonnegative() });
export const CaregiverAvailabilityInput = CaregiverVersion.extend({
  weekdays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
  windows: z.array(z.strictObject({ from: z.iso.date(), to: z.iso.date(), closed: z.boolean().default(false) })
    .refine(({ from, to }) => from < to)).max(40),
});
export const CaregiverModeration = CaregiverVersion.extend({
  decision: z.enum(["publish", "reject", "suspend"]), reason: z.string().trim().min(2).max(500),
});
