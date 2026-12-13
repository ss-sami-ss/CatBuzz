import { cookies } from "next/headers";
import { counselingPolicyVersion } from "@/shared/contracts/counseling";
import { counselingAssignments as assignments, counselingConsents as consents, counselingRequests as requests } from "../db/schema";
import { and, isNull, eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { clinicStaff, clinics, users, caregiverProfiles, adoptionReadiness } from "../db/schema";
import { resolveSession } from "../auth/auth-service";
import { SESSION_COOKIE } from "../auth/session-cookie";
import { listOwnCredentials } from "../auth/access-policy";
import { getCapabilities } from "./account-service";
import type { Space } from "@/app/account/spaces";

export async function activeId() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = token && await resolveSession({db:getDb(), now:()=>new Date()},token);
  return session && session.status === "active" ? session.userId : null;
}

export function previewAllowed(id: string | null) {
  return process.env.NODE_ENV === "development" && id === "00000000-0000-4000-8000-00000000a110";
}

export async function memberships(id: string) {
  return getDb().select({name:clinics.name, status:clinics.verifiedStatus, role:clinicStaff.role,
    services:clinics.services, address:clinics.publicAddress})
    .from(clinicStaff).innerJoin(clinics,eq(clinicStaff.clinicId,clinics.id)).where(eq(clinicStaff.userId,id));
}

export async function availableSpaces(id: string) {
  const [skills, credentials, centers, care] = await Promise.all([
    getCapabilities(getDb(),id), listOwnCredentials(getDb(),id,new Date()), memberships(id),
    getDb().select({ profile: caregiverProfiles.userId, permanent: adoptionReadiness.permanent, foster: adoptionReadiness.foster })
      .from(users).leftJoin(caregiverProfiles, eq(caregiverProfiles.userId, users.id))
      .leftJoin(adoptionReadiness, eq(adoptionReadiness.userId, users.id)).where(eq(users.id, id)).limit(1).then(([row]) => row),
  ]);
  const result: Space[] = ["personal"];
  for (const item of credentials) if (item.status === "verified" && !result.includes(item.profession)) result.push(item.profession);
  if (skills.length) result.push("volunteer");
  if (skills.some(s=>s==="transport" || s==="trapping")) result.push("rescuer");
  if (skills.includes("foster") || care?.profile || care?.permanent || care?.foster) result.push("foster");
  if (centers.some(c=>c.status==="verified" && c.role==="manager")) result.push("clinic");
  if (process.env.TRIAGE_REVIEWER_IDS?.split(",").some(v=>v.trim().toLowerCase()===id)) result.push("coordinator");
  return result;
}

export async function assignedRequests(id:string) {
  return getDb().select({id:requests.id, date:assignments.assignedAt})
    .from(assignments).innerJoin(requests, eq(requests.id,assignments.requestId))
    .innerJoin(consents,eq(consents.id,assignments.consentId))
    .where(and(eq(assignments.counselorId,id),isNull(assignments.endedAt),eq(requests.status,"assigned"),
      eq(consents.requestId,requests.id),eq(consents.subjectUserId,requests.subjectUserId),
      isNull(consents.revokedAt),eq(consents.policyVersion,counselingPolicyVersion),
      eq(consents.purpose,"animal_behavior_counseling")));
}
