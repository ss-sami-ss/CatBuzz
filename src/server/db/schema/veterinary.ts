import type { OnlineVisitKind,PatientInfo,Rx,Schedule } from "@/shared/contracts/visit-care";
import { clinics } from "./care";
import { check, jsonb,integer, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, id, version,tstz } from "./_shared";
import { cats } from "./cats";
import { professionalCredentials, users } from "./identity";
import { media } from "./media";

export const veterinaryRequests = pgTable("veterinary_requests", {
  id: id(),
  requesterId: uuid().notNull().references(() => users.id),
  catId: uuid().references(() => cats.id),
  subject: text().notNull(),
  patient:jsonb().$type<PatientInfo>(),
  targetId:uuid().references(()=>users.id),
  clinicId:uuid().references(()=>clinics.id),
  visitPlace: text().$type<"home" | "neighborhood">(),
  onlineKind: text().$type<OnlineVisitKind>(),
  visitArea: text(),
  visitWindow: text(),
  privateMeetingPoint: text(),
  privateDescription: text().notNull(),
  acceptedVeterinarianId: uuid().references(() => users.id),
  version: version(),
  createdAt: createdAt(),
}, (table) => [
  check("veterinary_visit_complete", sql`
    (visit_place IS NULL AND visit_area IS NULL AND visit_window IS NULL AND private_meeting_point IS NULL)
    OR (visit_place IS NOT NULL AND visit_place IN ('home','neighborhood')
      AND visit_area IS NOT NULL AND visit_window IS NOT NULL AND private_meeting_point IS NOT NULL)`),
  index("veterinary_requests_queue_idx").on(table.createdAt, table.id).where(sql`${table.acceptedVeterinarianId} IS NULL`),
  check("veterinary_request_online_kind", sql`
    (${table.visitPlace} IS NULL AND ${table.onlineKind} IN ('street','owned'))
    OR (${table.visitPlace} IS NOT NULL AND ${table.onlineKind} IS NULL)`),
  check("veterinary_request_parties_differ", sql`${table.requesterId} <> ${table.acceptedVeterinarianId}`),
]);

export const veterinaryOffers = pgTable("veterinary_offers", {
  id: id(),
  requestId: uuid().notNull().references(() => veterinaryRequests.id),
  veterinarianId: uuid().notNull().references(() => users.id),
  message: text().notNull(),
  createdAt: createdAt(),
}, (table) => [uniqueIndex("veterinary_offer_per_vet").on(table.requestId, table.veterinarianId)]);

export const veterinaryResults = pgTable("veterinary_results", {
  requestId: uuid().primaryKey().references(() => veterinaryRequests.id),
  veterinarianId: uuid().notNull().references(() => users.id),
  credentialId: uuid().notNull().references(() => professionalCredentials.id),
  veterinarianName: text(),
  note: text().notNull(),
  prescription:jsonb().$type<Rx>(),
  createdAt: createdAt(),
});

export const veterinaryAttachments = pgTable("veterinary_attachments", {
  mediaId: uuid().primaryKey().references(() => media.id),
  requestId: uuid().notNull().references(() => veterinaryRequests.id),
  expiresAt: tstz().notNull(),
}, (table) => [
  index("veterinary_attachments_request_idx").on(table.requestId),
  index("veterinary_attachments_expires_idx").on(table.expiresAt),
]);

export const visitHours=pgTable("visit_hours",{
  ownerId:uuid().primaryKey().references(()=>users.id),
  doctorId:uuid().notNull().references(()=>users.id),
  clinicId:uuid().references(()=>clinics.id),
  settings:jsonb().$type<Schedule>().notNull(),
});
export const visitReminders=pgTable("visit_reminders",{
  id:id(),requestId:uuid().notNull().references(()=>veterinaryRequests.id),
  userId:uuid().notNull().references(()=>users.id),item:integer().notNull(),
  sequence:integer().notNull(),title:text().notNull(),dueAt:tstz().notNull(),acknowledgedAt:tstz(),
},t=>[uniqueIndex("visit_reminders_request_id_item_sequence_key").on(t.requestId,t.item,t.sequence),
  index("visit_reminder_due").on(t.userId,t.dueAt)]);
