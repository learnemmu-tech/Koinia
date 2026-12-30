-- Central security event log. Separate from audit_logs because:
-- 1. audit_logs still stores client.connection rows that the trial cron deletes after 90 days.
-- 2. Existing donation verification writes still use the original audit_logs shape.
-- 3. Security events need category, severity, outcome, actor attribution, correlation IDs,
--    redacted metadata, and append-only application behavior.
-- Do not apply this migration automatically against Production.

CREATE TABLE IF NOT EXISTS "security_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "event_type" text NOT NULL,
  "category" text NOT NULL,
  "severity" text NOT NULL,
  "outcome" text NOT NULL,
  "actor_kind" text NOT NULL,
  "actor_user_id" uuid,
  "actor_role" text,
  "system_actor" text,
  "organization_id" uuid,
  "church_id" uuid,
  "entity_type" text,
  "entity_id" text,
  "correlation_id" text NOT NULL,
  "ip_address" text,
  "user_agent" text,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "before_hash" text,
  "after_hash" text,
  "webhook_provider" text,
  "webhook_event_id" text,
  "webhook_signature_valid" boolean,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "security_events_category_check" CHECK ("category" in ('donation','receiving_details','subscription','payment','refund','dispute','authentication','authorization','admin','storage','webhook','database','audit','infrastructure')),
  CONSTRAINT "security_events_severity_check" CHECK ("severity" in ('routine','important','high','critical')),
  CONSTRAINT "security_events_outcome_check" CHECK ("outcome" in ('success','denied','failed','detected')),
  CONSTRAINT "security_events_actor_kind_check" CHECK ("actor_kind" in ('user','system','anonymous'))
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_events" ADD CONSTRAINT "security_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_created_at_idx" ON "security_events" USING btree ("created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_organization_id_created_at_idx" ON "security_events" USING btree ("organization_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_church_id_created_at_idx" ON "security_events" USING btree ("church_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_actor_user_id_created_at_idx" ON "security_events" USING btree ("actor_user_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_category_created_at_idx" ON "security_events" USING btree ("category","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_correlation_id_idx" ON "security_events" USING btree ("correlation_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_events_entity_type_entity_id_idx" ON "security_events" USING btree ("entity_type","entity_id");
