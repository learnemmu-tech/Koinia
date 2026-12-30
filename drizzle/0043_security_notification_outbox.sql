-- Durable security notification outbox. Delivery is asynchronous and must never
-- roll back donation, subscription, refund, or entitlement mutations.
-- Do not apply this migration automatically against Production.

ALTER TYPE "notification_type" ADD VALUE IF NOT EXISTS 'security';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "security_notification_outbox" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "security_event_id" uuid NOT NULL,
  "recipient_user_id" uuid NOT NULL,
  "channel" text NOT NULL,
  "event_type" text NOT NULL,
  "audience" text NOT NULL,
  "organization_id" uuid,
  "church_id" uuid,
  "status" text DEFAULT 'pending' NOT NULL,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "max_attempts" integer DEFAULT 8 NOT NULL,
  "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
  "claimed_at" timestamp with time zone,
  "claimed_by" text,
  "last_error" text,
  "provider_message_id" text,
  "in_app_notification_id" uuid,
  "delivered_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "security_notification_outbox_channel_check" CHECK ("channel" in ('in_app', 'email')),
  CONSTRAINT "security_notification_outbox_audience_check" CHECK ("audience" in ('church_admin', 'billing_admin', 'super_admin')),
  CONSTRAINT "security_notification_outbox_status_check" CHECK ("status" in ('pending', 'processing', 'delivered', 'retryable_failure', 'dead_letter'))
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_notification_outbox" ADD CONSTRAINT "security_notification_outbox_security_event_id_fk" FOREIGN KEY ("security_event_id") REFERENCES "public"."security_events"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "security_notification_outbox" ADD CONSTRAINT "security_notification_outbox_recipient_user_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "security_notification_outbox_event_recipient_channel_unique" ON "security_notification_outbox" USING btree ("security_event_id", "recipient_user_id", "channel");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_notification_outbox_status_next_attempt_idx" ON "security_notification_outbox" USING btree ("status", "next_attempt_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_notification_outbox_claimed_at_idx" ON "security_notification_outbox" USING btree ("claimed_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "security_notification_outbox_organization_id_idx" ON "security_notification_outbox" USING btree ("organization_id");
