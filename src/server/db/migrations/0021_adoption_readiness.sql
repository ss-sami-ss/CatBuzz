CREATE TABLE "adoption_readiness" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"permanent" boolean NOT NULL,
	"foster" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "adoption_readiness" ADD CONSTRAINT "adoption_readiness_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;