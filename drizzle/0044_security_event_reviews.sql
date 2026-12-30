-- Acknowledgement records for security events. Original security_events rows
-- remain immutable evidence. Acknowledgement is not resolution.
-- Do not apply this migration automatically against Production.

CREATE TABLE IF NOT EXISTS "security_event_reviews" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "security_event_id" uuid NOT NULL,
  "reviewer_user_id" uuid NOT NULL,
  "audience" text NOT NULL,
  "organization_id" uuid,
  "church_id" uuid,
  "status" text DEFAULT 'acknowledged' NOT NULL,
  "reviewed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "security_event_reviews_audience_check" CHECK ("audience" in ('church_admin', 'billing_admin', 'super_admin')),
  CONSTRAINT "security_event_reviews_status_check" CHECK ("status" in ('acknowledged'))
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_event_reviews" ADD CONSTRAINT "security_event_reviews_security_event_id_fk" FOREIGN KEY ("security_event_id") REFERENCES "public"."security_events"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_event_reviews" ADD CONSTRAINT "security_event_reviews_reviewer_user_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "security_event_reviews_event_reviewer_audience_unique" ON "security_event_reviews" USING btree ("security_event_id", "reviewer_user_id", "audience");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_event_reviews_event_id_idx" ON "security_event_reviews" USING btree ("security_event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_event_reviews_reviewer_user_id_idx" ON "security_event_reviews" USING btree ("reviewer_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_severity_created_at_idx" ON "security_events" USING btree ("severity", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_event_type_created_at_idx" ON "security_events" USING btree ("event_type", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_outcome_created_at_idx" ON "security_events" USING btree ("outcome", "created_at");
