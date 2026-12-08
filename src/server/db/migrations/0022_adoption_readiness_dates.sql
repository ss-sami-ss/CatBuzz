ALTER TABLE "adoption_readiness" ADD COLUMN "from_date" date;--> statement-breakpoint
ALTER TABLE "adoption_readiness" ADD COLUMN "to_date" date;--> statement-breakpoint
ALTER TABLE "adoption_readiness" ADD CONSTRAINT "adoption_readiness_date_range" CHECK (
    ("adoption_readiness"."from_date" is null and "adoption_readiness"."to_date" is null)
    or ("adoption_readiness"."foster" and not "adoption_readiness"."permanent" and "adoption_readiness"."from_date" is not null
      and "adoption_readiness"."to_date" is not null and "adoption_readiness"."from_date" <= "adoption_readiness"."to_date")
  );