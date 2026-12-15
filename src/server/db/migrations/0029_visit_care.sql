ALTER TABLE veterinary_requests
 ADD COLUMN patient jsonb,
 ADD COLUMN target_id uuid REFERENCES users(id),
 ADD COLUMN clinic_id uuid REFERENCES clinics(id);
--> statement-breakpoint
ALTER TABLE veterinary_results ADD COLUMN prescription jsonb;
--> statement-breakpoint
CREATE TABLE visit_hours (
 owner_id uuid PRIMARY KEY REFERENCES users(id),
 doctor_id uuid NOT NULL REFERENCES users(id),
 clinic_id uuid REFERENCES clinics(id),
 settings jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE visit_reminders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES veterinary_requests(id),
 user_id uuid NOT NULL REFERENCES users(id),
 item integer NOT NULL,
 sequence integer NOT NULL,
 title text NOT NULL,
 due_at timestamptz NOT NULL,
 acknowledged_at timestamptz,
 UNIQUE(request_id,item,sequence)
);
--> statement-breakpoint
CREATE INDEX visit_reminder_due ON visit_reminders(user_id,due_at);
