CREATE TABLE "notification_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"urgent" boolean DEFAULT true NOT NULL,
	"quiet_start" time,
	"quiet_end" time,
	CONSTRAINT "notification_quiet_hours_pair" CHECK (("notification_preferences"."quiet_start" is null and "notification_preferences"."quiet_end" is null) or
    ("notification_preferences"."quiet_start" is not null and "notification_preferences"."quiet_end" is not null and "notification_preferences"."quiet_start" <> "notification_preferences"."quiet_end"))
);
--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;