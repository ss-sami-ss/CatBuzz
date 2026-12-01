CREATE TABLE "veterinary_attachments" (
	"media_id" uuid PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "veterinary_attachments" ADD CONSTRAINT "veterinary_attachments_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "veterinary_attachments" ADD CONSTRAINT "veterinary_attachments_request_id_veterinary_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."veterinary_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "veterinary_attachments_request_idx" ON "veterinary_attachments" USING btree ("request_id");