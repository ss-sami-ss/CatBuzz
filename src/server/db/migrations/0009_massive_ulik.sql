CREATE TABLE "veterinary_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"veterinarian_id" uuid NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "veterinary_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requester_id" uuid NOT NULL,
	"cat_id" uuid,
	"subject" text NOT NULL,
	"private_description" text NOT NULL,
	"accepted_veterinarian_id" uuid,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "veterinary_request_parties_differ" CHECK ("veterinary_requests"."requester_id" <> "veterinary_requests"."accepted_veterinarian_id")
);
--> statement-breakpoint
ALTER TABLE "veterinary_offers" ADD CONSTRAINT "veterinary_offers_request_id_veterinary_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."veterinary_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veterinary_offers" ADD CONSTRAINT "veterinary_offers_veterinarian_id_users_id_fk" FOREIGN KEY ("veterinarian_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veterinary_requests" ADD CONSTRAINT "veterinary_requests_requester_id_users_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veterinary_requests" ADD CONSTRAINT "veterinary_requests_cat_id_cats_id_fk" FOREIGN KEY ("cat_id") REFERENCES "public"."cats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veterinary_requests" ADD CONSTRAINT "veterinary_requests_accepted_veterinarian_id_users_id_fk" FOREIGN KEY ("accepted_veterinarian_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "veterinary_offer_per_vet" ON "veterinary_offers" USING btree ("request_id","veterinarian_id");--> statement-breakpoint
CREATE INDEX "veterinary_requests_queue_idx" ON "veterinary_requests" USING btree ("created_at","id") WHERE "veterinary_requests"."accepted_veterinarian_id" IS NULL;