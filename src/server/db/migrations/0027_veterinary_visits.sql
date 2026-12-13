ALTER TABLE "veterinary_requests"
  ADD COLUMN "visit_place" text,
  ADD COLUMN "visit_area" text,
  ADD COLUMN "visit_window" text,
  ADD COLUMN "private_meeting_point" text,
  ADD CONSTRAINT "veterinary_visit_complete" CHECK (
    (visit_place IS NULL AND visit_area IS NULL AND visit_window IS NULL AND private_meeting_point IS NULL)
    OR (visit_place IS NOT NULL AND visit_place IN ('home','neighborhood')
      AND visit_area IS NOT NULL AND visit_window IS NOT NULL AND private_meeting_point IS NOT NULL)
  );
