ALTER TABLE "adoption_readiness" ADD COLUMN "profile" jsonb;
--> statement-breakpoint
ALTER TABLE "lost_found_reports" ADD COLUMN "notice" jsonb, ADD COLUMN "photo" text,
  ADD COLUMN "version" integer NOT NULL DEFAULT 0;
