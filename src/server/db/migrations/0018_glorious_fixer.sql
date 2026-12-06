CREATE TYPE "public"."education_topic" AS ENUM('food', 'water', 'shelter', 'foster', 'aftercare');--> statement-breakpoint
CREATE TYPE "public"."hazard_category" AS ENUM('traffic', 'construction', 'environment', 'other');--> statement-breakpoint
CREATE TYPE "public"."hazard_status" AS ENUM('pending', 'published', 'dismissed');--> statement-breakpoint
CREATE TABLE "education_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"revision" integer NOT NULL,
	"topic" "education_topic" NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "education_revision_positive" CHECK ("education_revisions"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "hazard_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid NOT NULL,
	"client_report_id" uuid NOT NULL,
	"category" "hazard_category" NOT NULL,
	"private_description" text NOT NULL,
	"status" "hazard_status" DEFAULT 'pending' NOT NULL,
	"public_summary" text,
	"public_cell_id" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hazard_publication_reviewed" CHECK ("hazard_reports"."status" <> 'published' or
    ("hazard_reports"."public_summary" is not null and "hazard_reports"."public_cell_id" is not null and "hazard_reports"."reviewed_by" is not null and "hazard_reports"."reviewed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "education_revisions" ADD CONSTRAINT "education_revisions_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hazard_reports" ADD CONSTRAINT "hazard_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hazard_reports" ADD CONSTRAINT "hazard_reports_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "education_revisions_slug_revision_key" ON "education_revisions" USING btree ("slug","revision");--> statement-breakpoint
CREATE UNIQUE INDEX "hazard_reports_client_key" ON "hazard_reports" USING btree ("reporter_id","client_report_id");--> statement-breakpoint
CREATE INDEX "hazard_reports_queue_idx" ON "hazard_reports" USING btree ("status","created_at");