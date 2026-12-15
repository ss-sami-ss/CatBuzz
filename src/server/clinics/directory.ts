import { and, asc, eq, gt, notInArray } from "drizzle-orm";
import { OpeningHours, type PublicClinic } from "@/shared/contracts/clinics";
import { Uuid } from "@/shared/contracts/common";
import type { Db } from "../db/client";
import { clinics } from "../db/schema";
import { ApiError } from "../http/api-error";
import { decodeCursor, encodeCursor } from "../http/cursor";

function publicClinic(row: typeof clinics.$inferSelect): PublicClinic {
  const consent = row.contactConsent === "granted" && row.verifiedStatus === "verified";
  return {
    id: row.id,
    name: row.name,
    address: consent ? row.publicAddress : null,
    center: consent ? [row.location.x, row.location.y] : null,
    phone: consent ? row.publicPhone : null,
    timezone: row.timezone,
    services: row.services,
    openingHours: OpeningHours.safeParse(row.openingHours).data ?? [],
    status: row.verifiedStatus,
  };
}

export async function listClinics(db: Db, query: { cursor?: string; limit: number }, secret: string) {
  const pos = query.cursor ? decodeCursor(query.cursor, secret) : undefined;
  if (pos && (pos.sortKey !== "clinics" || !Uuid.safeParse(pos.id).success)) throw new ApiError("INVALID_CURSOR");
  const rows = await db.select().from(clinics).where(and(notInArray(clinics.verifiedStatus, ["pending","rejected"]), pos ? gt(clinics.id, pos.id) : undefined))
    .orderBy(asc(clinics.id)).limit(query.limit + 1);
  const items = rows.slice(0, query.limit).map(publicClinic);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > query.limit && last
    ? encodeCursor({ id: last.id, sortKey: "clinics" }, secret) : null };
}

export async function getClinic(db: Db, id: string) {
  const [row] = await db.select().from(clinics).where(and(eq(clinics.id, id), notInArray(clinics.verifiedStatus, ["pending","rejected"])));
  if (!row) throw new ApiError("NOT_FOUND");
  return publicClinic(row);
}

export async function approvedLocations(db: Db) {
  return db.select({ id: clinics.id, name: clinics.name, address: clinics.publicAddress,
    services: clinics.services, location: clinics.location }).from(clinics)
    .where(and(eq(clinics.verifiedStatus, "verified"), eq(clinics.contactConsent, "granted")))
    .orderBy(asc(clinics.name)).then(rows => rows.map(({ location, ...row }) => ({
      ...row, lng: location.x, lat: location.y,
    })));
}

// Filter the complete public directory, not just the first API cursor page.
export async function publicDirectory(db: Db) {
  const rows=await db.select().from(clinics)
    .where(notInArray(clinics.verifiedStatus,["pending","rejected"]))
    .orderBy(asc(clinics.name),asc(clinics.id));
  return rows.map(publicClinic);
}
