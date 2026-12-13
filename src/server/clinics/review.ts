import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { cookies } from "next/headers";
import { resolveSession } from "../auth/auth-service";
import { SESSION_COOKIE } from "../auth/session-cookie";
import { getDb, type Db } from "../db/client";
import { auditLogs, clinics, clinicStaff } from "../db/schema";
import candidates from "../../app/home/tehran-vets.json";

export function canReviewClinics(id: string) {
  return !!id && (process.env.CLINIC_REVIEWER_IDS ?? "").split(",").some(value => value.trim().toLowerCase() === id);
}

export async function clinicReviewer() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await resolveSession({ db: getDb(), now: () => new Date() }, token);
  return session?.status === "active" && canReviewClinics(session.userId) ? session.userId : null;
}

const proposals = candidates.map(candidate => {
  const hex = createHash("sha256").update("catbuzz:osm:" + candidate.lng + ":" + candidate.lat).digest("hex");
  const id = [hex.slice(0,8), hex.slice(8,12), "8"+hex.slice(13,16), "a"+hex.slice(17,20), hex.slice(20,32)].join("-");
  return { ...candidate, id, version: -1, address: "", services: [] as string[], status: "pending" as const };
});

export async function localClinicPreview(db: Db) {
  if (process.env.NODE_ENV !== "development") return [];
  const rows = await db.select({ id: clinics.id }).from(clinics);
  const decided = new Set(rows.map(row => row.id));
  return proposals.filter(row => !decided.has(row.id)).map(({ id, name, lng, lat }) => ({
    id, name, lng, lat, preview: true, address: "", services: [],
  }));
}

export async function clinicQueue(db: Db, actor: string) {
  if (!canReviewClinics(actor)) throw new Error("FORBIDDEN");
  const rows = await db.select().from(clinics);
  const existing = new Set(rows.map(row => row.id));
  const applicants = await db.select().from(clinicStaff).where(eq(clinicStaff.role, "applicant"));
  return [...proposals.filter(p => !existing.has(p.id)).map(p=>({...p, applicant:null})), ...rows.map(row => ({
    id: row.id, name: row.name, lng: row.location.x, lat: row.location.y, address: row.publicAddress,
    applicant: applicants.find(c=>c.clinicId===row.id)?.userId ?? null,
    services: row.services, version: row.version, status: row.verifiedStatus,
  }))];
}

const decision = z.object({
  id: z.uuid(), version: z.coerce.number().int().min(-1), decision: z.enum(["verify", "reject"]),
  name: z.string().trim().min(2).max(160), address: z.string().trim().max(500),
  lat: z.coerce.number().min(35.55).max(35.86), lng: z.coerce.number().min(51.1).max(51.65),
  manager: z.literal("on").optional(), services: z.string().trim().max(500), consent: z.literal("on").optional(), checked: z.literal("on").optional(),
});

export async function reviewClinic(db: Db, actor: string, data: unknown) {
  if (!canReviewClinics(actor)) return "forbidden";
  const result = decision.safeParse(data);
  if (!result.success) return "invalid";
  const input = result.data;
  const services = [...new Set(input.services.split(/[,،\n]/).map(v => v.trim()).filter(Boolean))];
  const verify = input.decision === "verify";
  if (verify && (!input.consent || !input.checked || input.address.length < 4 || !services.length)) return "invalid";
  const proposal = proposals.find(p => p.id === input.id);
  const status = verify ? "verified" as const : "rejected" as const;
  const content = { name: input.name, publicAddress: input.address, services,
    location: { x: input.lng, y: input.lat }, contactConsent: "granted" };
  return db.transaction(async tx => {
    const [applicant] = await tx.select().from(clinicStaff).where(and(eq(clinicStaff.clinicId,input.id),eq(clinicStaff.role,"applicant")));
    if (applicant?.userId === actor) return "forbidden";
    let saved;
    if (input.version === -1) {
      if (!proposal) return "invalid";
      [saved] = await tx.insert(clinics).values({
        id: proposal.id, verifiedStatus: status,
        ...(verify ? content : { name: proposal.name, publicAddress: "", location: { x: proposal.lng, y: proposal.lat } }),
      }).onConflictDoNothing().returning({ id: clinics.id });
    } else {
      [saved] = await tx.update(clinics).set({
        verifiedStatus: status, version: input.version + 1,
        ...(verify ? content : { contactConsent: null }),
      }).where(and(eq(clinics.id, input.id), eq(clinics.version, input.version))).returning({ id: clinics.id });
    }
    if (!saved) return "conflict";
    if (verify && input.manager && applicant) {
      await tx.update(clinicStaff).set({role:"manager"}).where(eq(clinicStaff.id,applicant.id));
      await tx.insert(auditLogs).values({actorId:actor,action:"clinic.manager_verified",resourceKind:"clinic",resourceId:saved.id,changes:{staffId:applicant.id}});
    }
    await tx.insert(auditLogs).values({ actorId: actor, action: "clinic." + status, resourceKind: "clinic",
      resourceId: saved.id, changes: { status, version: input.version + 1, consentConfirmed: verify } });
    return "saved";
  });
}
