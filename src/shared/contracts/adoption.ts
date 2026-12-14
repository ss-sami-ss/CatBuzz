import { z } from "zod";
import { IsoDateTime, Uuid } from "./common";

const area = z.string().trim().min(2).max(80);
export const ReadinessProfile = z.strictObject({
  city:area, district:area, capacity:z.number().int().min(1).max(10),
  experience:z.string().trim().min(2).max(350), conditions:z.string().trim().min(2).max(500),
  published:z.boolean(),
});
export type ReadinessProfile = z.infer<typeof ReadinessProfile>;
export const AdoptionReadinessInput = z.strictObject({
  profile: ReadinessProfile.optional(),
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
export const LostNotice = z.strictObject({
  name:z.string().trim().max(60), city:area, district:area, color:area,
  sex:z.enum(["unknown","male","female"]), age:z.string().trim().max(40),
  marks:z.string().trim().max(250), published:z.boolean(),
});
export type LostNotice = z.infer<typeof LostNotice>;
const reportFields = {
  notice:LostNotice.optional(),
  photo:z.string().max(5600000).regex(/^data:image\/(jpeg|webp|png);base64,[a-zA-Z0-9+/=]+$/).nullable().optional(),
  type: z.enum(["lost", "found"]), catId: Uuid.optional(),
  description: z.string().trim().min(2).max(800), lastSeenAt: IsoDateTime.optional(),
};
const hasDate = (input:{notice?:LostNotice;lastSeenAt?:string}) => !input.notice?.published || !!input.lastSeenAt;
export const LostFoundInput=z.strictObject(reportFields).refine(hasDate);
export const EditLostFound=z.strictObject({...reportFields,version:z.number().int().nonnegative()}).refine(hasDate);

export const OwnershipDecision = z.strictObject({
  version: z.number().int().nonnegative(),
  decision: z.enum(["approve", "reject", "withdraw"]),
});
