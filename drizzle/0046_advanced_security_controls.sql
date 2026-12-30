-- Phase 7: financial change approvals and incident response records.
-- Do not apply this migration automatically against Production.

CREATE TABLE IF NOT EXISTS "financial_change_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "church_id" uuid NOT NULL,
  "change_type" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "requested_by_user_id" uuid NOT NULL,
  "decided_by_user_id" uuid,
  "payload_ciphertext" text NOT NULL,
  "payload_hash" text NOT NULL,
  "confirmation_summary" text NOT NULL,
  "single_admin_exception" boolean DEFAULT false NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "decided_at" timestamp with time zone,
  "executed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "financial_change_requests_change_type_check" CHECK ("change_type" in ('bank_transfer', 'upi_id', 'upi_qr', 'qr_remove')),
  CONSTRAINT "financial_change_requests_status_check" CHECK ("status" in ('pending', 'approved', 'rejected', 'expired', 'executed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "security_incidents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "classification" text NOT NULL,
  "severity" text NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "organization_id" uuid,
  "church_id" uuid,
  "assigned_user_id" uuid,
  "created_by_user_id" uuid NOT NULL,
  "containment_guidance" text,
  "evidence_guidance" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "closed_at" timestamp with time zone,
  CONSTRAINT "security_incidents_classification_check" CHECK ("classification" in ('authentication', 'authorization', 'financial', 'webhook', 'infrastructure', 'other')),
  CONSTRAINT "security_incidents_severity_check" CHECK ("severity" in ('important', 'high', 'critical')),
  CONSTRAINT "security_incidents_status_check" CHECK ("status" in ('open', 'investigating', 'contained', 'closed'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "security_incident_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "incident_id" uuid NOT NULL,
  "security_event_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "security_incident_notes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "incident_id" uuid NOT NULL,
  "author_user_id" uuid NOT NULL,
  "kind" text DEFAULT 'note' NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "security_incident_notes_kind_check" CHECK ("kind" in ('note', 'status', 'assignment'))
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "financial_change_requests" ADD CONSTRAINT "financial_change_requests_church_organization_fk" FOREIGN KEY ("church_id", "organization_id") REFERENCES "public"."churches"("id", "organization_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "financial_change_requests" ADD CONSTRAINT "financial_change_requests_requested_by_user_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "financial_change_requests" ADD CONSTRAINT "financial_change_requests_decided_by_user_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_incidents" ADD CONSTRAINT "security_incidents_assigned_user_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_incidents" ADD CONSTRAINT "security_incidents_created_by_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_incident_events" ADD CONSTRAINT "security_incident_events_incident_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."security_incidents"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_incident_events" ADD CONSTRAINT "security_incident_events_security_event_id_fk" FOREIGN KEY ("security_event_id") REFERENCES "public"."security_events"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_incident_notes" ADD CONSTRAINT "security_incident_notes_incident_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."security_incidents"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_incident_notes" ADD CONSTRAINT "security_incident_notes_author_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "financial_change_requests_church_pending_unique" ON "financial_change_requests" USING btree ("church_id") WHERE "status" = 'pending';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "financial_change_requests_church_id_status_idx" ON "financial_change_requests" USING btree ("church_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "financial_change_requests_expires_at_idx" ON "financial_change_requests" USING btree ("expires_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_incidents_status_created_at_idx" ON "security_incidents" USING btree ("status", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_incidents_church_id_idx" ON "security_incidents" USING btree ("church_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_incidents_organization_id_idx" ON "security_incidents" USING btree ("organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "security_incident_events_incident_event_unique" ON "security_incident_events" USING btree ("incident_id", "security_event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_incident_notes_incident_id_created_at_idx" ON "security_incident_notes" USING btree ("incident_id", "created_at");
