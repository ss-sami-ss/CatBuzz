ALTER TABLE "user_private" ADD COLUMN "password_hash" text;--> statement-breakpoint
ALTER TABLE "auth_challenges" ADD COLUMN "registration" jsonb;