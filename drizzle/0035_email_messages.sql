CREATE TABLE IF NOT EXISTS "email_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "recipient" text NOT NULL,
  "sender" text NOT NULL,
  "subject" text NOT NULL,
  "template_id" text,
  "identity_key" text DEFAULT 'notifications' NOT NULL,
  "user_id" uuid,
  "organization_id" uuid,
  "church_id" uuid,
  "provider" text DEFAULT 'resend' NOT NULL,
  "provider_message_id" text,
  "status" text DEFAULT 'queued' NOT NULL,
  "error" text,
  "idempotency_key" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "submitted_at" timestamp with time zone,
  "delivered_at" timestamp with time zone,
  "failed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "email_messages_idempotency_key_uidx" ON "email_messages" ("idempotency_key");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "email_messages_provider_message_id_uidx" ON "email_messages" ("provider_message_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_messages_organization_id_idx" ON "email_messages" ("organization_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_messages_status_idx" ON "email_messages" ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_messages_created_at_idx" ON "email_messages" ("created_at");
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_church_id_churches_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."churches"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "email_webhook_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "provider" text DEFAULT 'resend' NOT NULL,
  "event_id" text NOT NULL,
  "event_type" text NOT NULL,
  "provider_message_id" text,
  "received_at" timestamp with time zone DEFAULT now() NOT NULL,
  "processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "email_webhook_events_provider_event_id_uidx" ON "email_webhook_events" ("provider","event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_webhook_events_provider_message_id_idx" ON "email_webhook_events" ("provider_message_id");
