CREATE TABLE IF NOT EXISTS "church_custom_domains" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "church_id" uuid NOT NULL,
  "organization_id" uuid NOT NULL,
  "hostname" text NOT NULL,
  "is_primary" boolean DEFAULT false NOT NULL,
  "status" text DEFAULT 'pending_dns' NOT NULL,
  "verification_status" text DEFAULT 'pending' NOT NULL,
  "ssl_status" text DEFAULT 'pending' NOT NULL,
  "verification_method" text,
  "vercel_name" text,
  "dns_records" jsonb,
  "last_error" text,
  "verified_at" timestamp with time zone,
  "connected_at" timestamp with time zone,
  "last_checked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "church_custom_domains_hostname_uidx" ON "church_custom_domains" ("hostname");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "church_custom_domains_church_id_idx" ON "church_custom_domains" ("church_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "church_custom_domains_status_idx" ON "church_custom_domains" ("status");
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "church_custom_domains" ADD CONSTRAINT "church_custom_domains_church_id_churches_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."churches"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "church_custom_domains" ADD CONSTRAINT "church_custom_domains_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
