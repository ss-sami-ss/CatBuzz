import { z } from "zod";
import { Uuid } from "./common";

export const InKindInput = z.strictObject({
  targetKind: z.enum(["cat", "colony", "mission"]),
  targetId: Uuid,
  item: z.string().trim().min(2).max(100),
  quantity: z.string().regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/).refine((value) => Number(value) > 0),
  unit: z.enum(["item", "kg", "g", "l", "ml", "day"]),
}).meta({ id: "InKindInput" });

export const InKindDelivery = z.strictObject({
  evidenceMediaId: Uuid.optional(),
}).meta({ id: "InKindDelivery" });

export const MotherRelationship = z.strictObject({ childCatId: Uuid }).meta({ id: "MotherRelationship" });
