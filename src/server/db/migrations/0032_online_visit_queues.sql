ALTER TABLE "veterinary_requests" ADD COLUMN "online_kind" text;
--> statement-breakpoint
UPDATE "veterinary_requests" AS visit SET "online_kind" = CASE
  WHEN EXISTS (SELECT 1 FROM "cats" WHERE "id" = visit."cat_id" AND "custody" = 'owned') THEN 'owned'
  ELSE 'street' END
WHERE visit."visit_place" IS NULL;
--> statement-breakpoint
ALTER TABLE "veterinary_requests" ADD CONSTRAINT "veterinary_request_online_kind" CHECK (
  ("visit_place" IS NULL AND "online_kind" IN ('street', 'owned'))
  OR ("visit_place" IS NOT NULL AND "online_kind" IS NULL)
);
