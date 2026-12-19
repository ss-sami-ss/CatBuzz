import { and, asc, eq, isNull } from "drizzle-orm";
import type { PetPassport } from "@/shared/contracts/pets";
import type { Db } from "../db/client";
import { cats } from "../db/schema";

export const ownedPetFields = {
  id: cats.id, name: cats.currentName, sex: cats.sex, age: cats.ageEstimate, markings: cats.markings,
};

export function ownedPetFilter(owner: string) {
  return and(eq(cats.ownerUserId, owner), eq(cats.custody, "owned"), eq(cats.lifecycle, "active"), isNull(cats.archivedAt));
}

export async function listPets(db: Db, owner: string) {
  const rows = await db.select(ownedPetFields).from(cats).where(ownedPetFilter(owner))
    .orderBy(asc(cats.currentName), asc(cats.id));
  return rows.map(pet => ({ ...pet, name: pet.name ?? "بی‌نام", markings: pet.markings ?? "" }));
}

export async function registerPet(db: Db, owner: string, input: PetPassport) {
  const [pet] = await db.insert(cats).values({
    currentName: input.name, sex: input.sex, ageEstimate: input.age, markings: input.markings || null,
    custody: "owned", ownerUserId: owner, createdBy: owner,
  }).returning({ id: cats.id });
  return { ...input, id: pet!.id };
}
