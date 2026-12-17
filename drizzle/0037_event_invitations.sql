ALTER TYPE "notification_type" ADD VALUE IF NOT EXISTS 'event_invitation';
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "event_invitation_status" AS ENUM('pending', 'accepted', 'rejected');
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "invite_other_churches" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "event_invitations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "event_id" uuid NOT NULL,
  "inviting_church_id" uuid NOT NULL,
  "receiving_church_id" uuid NOT NULL,
  "receiving_organization_id" uuid NOT NULL,
  "status" "event_invitation_status" DEFAULT 'pending' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "decided_at" timestamp with time zone,
  "decided_by" uuid,
  "notified_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "event_invitations_event_receiving_unique" ON "event_invitations" ("event_id","receiving_church_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "event_invitations_receiving_status_idx" ON "event_invitations" ("receiving_church_id","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "event_invitations_event_id_idx" ON "event_invitations" ("event_id");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_receiving_church_fk" FOREIGN KEY ("receiving_church_id","receiving_organization_id") REFERENCES "public"."churches"("id","organization_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
