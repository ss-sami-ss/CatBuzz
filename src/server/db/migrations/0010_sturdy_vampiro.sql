CREATE TABLE "veterinary_results" (
	"request_id" uuid PRIMARY KEY NOT NULL,
	"veterinarian_id" uuid NOT NULL,
	"credential_id" uuid NOT NULL,
	"veterinarian_name" text,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "veterinary_results" ADD CONSTRAINT "veterinary_results_request_id_veterinary_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."veterinary_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veterinary_results" ADD CONSTRAINT "veterinary_results_veterinarian_id_users_id_fk" FOREIGN KEY ("veterinarian_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veterinary_results" ADD CONSTRAINT "veterinary_results_credential_id_professional_credentials_id_fk" FOREIGN KEY ("credential_id") REFERENCES "public"."professional_credentials"("id") ON DELETE no action ON UPDATE no action;