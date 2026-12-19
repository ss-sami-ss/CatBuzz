import { z } from "zod";

export const PetPassport = z.strictObject({
  name: z.string().trim().min(1).max(80),
  sex: z.enum(["female", "male", "unknown"]),
  age: z.enum(["kitten", "young", "adult", "senior", "unknown"]),
  markings: z.string().trim().max(200),
});

export type PetPassport = z.infer<typeof PetPassport>;
export type Pet = PetPassport & { id: string };
