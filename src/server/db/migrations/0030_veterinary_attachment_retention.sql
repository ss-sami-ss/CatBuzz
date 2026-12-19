ALTER TABLE "veterinary_attachments" ADD COLUMN "expires_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "veterinary_attachments" AS attachment
SET "expires_at" = request."created_at" + interval '30 days'
FROM "veterinary_requests" AS request
WHERE request."id" = attachment."request_id";
--> statement-breakpoint
ALTER TABLE "veterinary_attachments" ALTER COLUMN "expires_at" SET NOT NULL;
--> statement-breakpoint
CREATE INDEX "veterinary_attachments_expires_idx" ON "veterinary_attachments" ("expires_at");
