import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tstz, version } from "./_shared";
import { users } from "./identity";

export const educationTopic = pgEnum("education_topic", ["food", "water", "shelter", "foster", "aftercare"]);
export const hazardCategory = pgEnum("hazard_category", ["traffic", "construction", "environment", "other"]);
export const hazardStatus = pgEnum("hazard_status", ["pending", "published", "dismissed"]);

export const educationRevisions = pgTable("education_revisions", {
  id: id(),
  slug: text().notNull(),
  revision: integer().notNull(),
  topic: educationTopic().notNull(),
  title: text().notNull(),
  body: text().notNull(),
  reviewerId: uuid().notNull().references(() => users.id),
  reviewedAt: createdAt(),
}, (t) => [
  uniqueIndex("education_revisions_slug_revision_key").on(t.slug, t.revision),
  check("education_revision_positive", sql`${t.revision} > 0`),
]);

export const hazardReports = pgTable("hazard_reports", {
  id: id(),
  reporterId: uuid().notNull().references(() => users.id),
  clientReportId: uuid().notNull(),
  category: hazardCategory().notNull(),
  privateDescription: text().notNull(),
  status: hazardStatus().notNull().default("pending"),
  publicSummary: text(),
  publicCellId: text(),
  reviewedBy: uuid().references(() => users.id),
  reviewedAt: tstz(),
  version: version(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("hazard_reports_client_key").on(t.reporterId, t.clientReportId),
  index("hazard_reports_queue_idx").on(t.status, t.createdAt),
  check("hazard_publication_reviewed", sql`${t.status} <> 'published' or
    (${t.publicSummary} is not null and ${t.publicCellId} is not null and ${t.reviewedBy} is not null and ${t.reviewedAt} is not null)`),
]);
