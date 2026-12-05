CREATE TABLE "placement_followups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"placement_id" uuid NOT NULL,
	"scheduled_date" date NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"outcome" text,
	"note" text,
	"completed_at" timestamp with time zone,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "placement_followups_status" CHECK ("placement_followups"."status" in ('proposed', 'agreed', 'revoked', 'completed')),
	CONSTRAINT "placement_followups_outcome" CHECK ("placement_followups"."outcome" is null or "placement_followups"."outcome" in ('stable', 'needs_followup')),
	CONSTRAINT "placement_followups_completed" CHECK (("placement_followups"."status" = 'completed') = ("placement_followups"."outcome" is not null and "placement_followups"."completed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "placement_followups" ADD CONSTRAINT "placement_followups_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "placement_followups_date_key" ON "placement_followups" USING btree ("placement_id","scheduled_date");