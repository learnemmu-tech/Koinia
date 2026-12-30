-- Phase 6: database-level audit triggers, append-only audit tables, and archive export state.
-- Do not apply this migration automatically against Production.
-- Triggers do not protect against PostgreSQL superusers or roles that can disable triggers.

CREATE TABLE IF NOT EXISTS "database_audit_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "table_name" text NOT NULL,
  "operation" text NOT NULL,
  "row_pk" text NOT NULL,
  "organization_id" uuid,
  "church_id" uuid,
  "db_role" text NOT NULL,
  "session_role" text NOT NULL,
  "application_name" text,
  "client_addr" text,
  "txid" bigint NOT NULL,
  "before_hash" text,
  "after_hash" text,
  "safe_before" jsonb,
  "safe_after" jsonb,
  "occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "database_audit_log_operation_check" CHECK ("operation" in ('INSERT', 'UPDATE', 'DELETE'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "database_audit_log_occurred_at_id_idx" ON "database_audit_log" USING btree ("occurred_at", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "database_audit_log_table_occurred_at_idx" ON "database_audit_log" USING btree ("table_name", "occurred_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "database_audit_log_organization_id_idx" ON "database_audit_log" USING btree ("organization_id", "occurred_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_archive_batches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "batch_key" text NOT NULL,
  "source" text NOT NULL,
  "sequence" integer NOT NULL,
  "first_record_id" uuid NOT NULL,
  "last_record_id" uuid NOT NULL,
  "first_occurred_at" timestamp with time zone NOT NULL,
  "last_occurred_at" timestamp with time zone NOT NULL,
  "record_count" integer NOT NULL,
  "prev_hash" text NOT NULL,
  "batch_hash" text NOT NULL,
  "manifest_hash" text NOT NULL,
  "s3_bucket" text,
  "records_key" text NOT NULL,
  "manifest_key" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "last_error" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "exported_at" timestamp with time zone,
  CONSTRAINT "audit_archive_batches_source_check" CHECK ("source" in ('security_events', 'database_audit_log')),
  CONSTRAINT "audit_archive_batches_status_check" CHECK ("status" in ('pending', 'exported', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "audit_archive_batches_batch_key_unique" ON "audit_archive_batches" USING btree ("batch_key");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "audit_archive_batches_source_sequence_unique" ON "audit_archive_batches" USING btree ("source", "sequence");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_archive_batches_status_idx" ON "audit_archive_batches" USING btree ("status", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_archive_cursors" (
  "source" text PRIMARY KEY NOT NULL,
  "last_occurred_at" timestamp with time zone,
  "last_record_id" uuid,
  "last_sequence" integer DEFAULT 0 NOT NULL,
  "last_batch_hash" text DEFAULT '0000000000000000000000000000000000000000000000000000000000000000' NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "audit_archive_cursors_source_check" CHECK ("source" in ('security_events', 'database_audit_log'))
);
--> statement-breakpoint
INSERT INTO "audit_archive_cursors" ("source") VALUES ('security_events'), ('database_audit_log')
ON CONFLICT ("source") DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION faithsouls_sha256_hex(payload text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT encode(sha256(convert_to(coalesce(payload, ''), 'UTF8')), 'hex');
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION faithsouls_is_sensitive_audit_key(key text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT key ~* '(password|passwd|secret|token|authorization|cookie|session|api[_-]?key|private[_-]?key|access[_-]?key|credential|ciphertext|cipher|webhook[_-]?secret|card(number)?|cvv|cvc|otp|pin|account[_-]?number|bank[_-]?account|iban|upi|vpa|donor[_-]?name|donor[_-]?email|donor[_-]?phone|customer[_-]?name|customer[_-]?email|payment[_-]?reference|transaction[_-]?id|internal[_-]?notes|original[_-]?filename|ifsc)';
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION faithsouls_redact_audit_jsonb(input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  result jsonb := '{}'::jsonb;
  arr jsonb := '[]'::jsonb;
  key text;
  value jsonb;
  elem jsonb;
BEGIN
  IF input IS NULL THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(input) = 'array' THEN
    FOR elem IN SELECT jsonb_array_elements(input)
    LOOP
      arr := arr || jsonb_build_array(faithsouls_redact_audit_jsonb(elem));
    END LOOP;
    RETURN arr;
  END IF;
  IF jsonb_typeof(input) <> 'object' THEN
    RETURN input;
  END IF;
  FOR key, value IN SELECT * FROM jsonb_each(input)
  LOOP
    IF key = 'account_number_last4' THEN
      result := result || jsonb_build_object(key, value);
    ELSIF faithsouls_is_sensitive_audit_key(key) THEN
      result := result || jsonb_build_object(key, '"[redacted]"'::jsonb);
    ELSIF jsonb_typeof(value) IN ('object', 'array') THEN
      result := result || jsonb_build_object(key, faithsouls_redact_audit_jsonb(value));
    ELSE
      result := result || jsonb_build_object(key, value);
    END IF;
  END LOOP;
  RETURN result;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION faithsouls_audit_row_pk(tbl text, row_data jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF tbl = 'church_donation_profiles' THEN
    RETURN coalesce(row_data->>'church_id', '');
  END IF;
  IF tbl = 'donation_campaign_methods' THEN
    RETURN coalesce(row_data->>'campaign_id', '') || ':' || coalesce(row_data->>'method', '');
  END IF;
  RETURN coalesce(row_data->>'id', '');
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION faithsouls_write_database_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  before_row jsonb;
  after_row jsonb;
  safe_before jsonb;
  safe_after jsonb;
  pk text;
  org_id uuid;
  church uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    after_row := to_jsonb(NEW);
    safe_after := faithsouls_redact_audit_jsonb(after_row);
    pk := faithsouls_audit_row_pk(TG_TABLE_NAME, after_row);
    org_id := NULLIF(after_row->>'organization_id', '')::uuid;
    church := NULLIF(after_row->>'church_id', '')::uuid;
    INSERT INTO database_audit_log (
      table_name, operation, row_pk, organization_id, church_id,
      db_role, session_role, application_name, client_addr, txid,
      before_hash, after_hash, safe_before, safe_after
    ) VALUES (
      TG_TABLE_NAME, TG_OP, pk, org_id, church,
      current_user, session_user, current_setting('application_name', true),
      inet_client_addr()::text, txid_current(),
      NULL, faithsouls_sha256_hex(safe_after::text), NULL, safe_after
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    before_row := to_jsonb(OLD);
    after_row := to_jsonb(NEW);
    safe_before := faithsouls_redact_audit_jsonb(before_row);
    safe_after := faithsouls_redact_audit_jsonb(after_row);
    pk := faithsouls_audit_row_pk(TG_TABLE_NAME, after_row);
    org_id := COALESCE(NULLIF(after_row->>'organization_id', '')::uuid, NULLIF(before_row->>'organization_id', '')::uuid);
    church := COALESCE(NULLIF(after_row->>'church_id', '')::uuid, NULLIF(before_row->>'church_id', '')::uuid);
    INSERT INTO database_audit_log (
      table_name, operation, row_pk, organization_id, church_id,
      db_role, session_role, application_name, client_addr, txid,
      before_hash, after_hash, safe_before, safe_after
    ) VALUES (
      TG_TABLE_NAME, TG_OP, pk, org_id, church,
      current_user, session_user, current_setting('application_name', true),
      inet_client_addr()::text, txid_current(),
      faithsouls_sha256_hex(safe_before::text), faithsouls_sha256_hex(safe_after::text),
      safe_before, safe_after
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    before_row := to_jsonb(OLD);
    safe_before := faithsouls_redact_audit_jsonb(before_row);
    pk := faithsouls_audit_row_pk(TG_TABLE_NAME, before_row);
    org_id := NULLIF(before_row->>'organization_id', '')::uuid;
    church := NULLIF(before_row->>'church_id', '')::uuid;
    INSERT INTO database_audit_log (
      table_name, operation, row_pk, organization_id, church_id,
      db_role, session_role, application_name, client_addr, txid,
      before_hash, after_hash, safe_before, safe_after
    ) VALUES (
      TG_TABLE_NAME, TG_OP, pk, org_id, church,
      current_user, session_user, current_setting('application_name', true),
      inet_client_addr()::text, txid_current(),
      faithsouls_sha256_hex(safe_before::text), NULL, safe_before, NULL
    );
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION faithsouls_forbid_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('is_superuser') = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'security_events' AND TG_OP = 'UPDATE' THEN
    IF NEW.id IS NOT DISTINCT FROM OLD.id
      AND NEW.event_type IS NOT DISTINCT FROM OLD.event_type
      AND NEW.category IS NOT DISTINCT FROM OLD.category
      AND NEW.severity IS NOT DISTINCT FROM OLD.severity
      AND NEW.outcome IS NOT DISTINCT FROM OLD.outcome
      AND NEW.actor_kind IS NOT DISTINCT FROM OLD.actor_kind
      AND NEW.actor_role IS NOT DISTINCT FROM OLD.actor_role
      AND NEW.system_actor IS NOT DISTINCT FROM OLD.system_actor
      AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
      AND NEW.church_id IS NOT DISTINCT FROM OLD.church_id
      AND NEW.entity_type IS NOT DISTINCT FROM OLD.entity_type
      AND NEW.entity_id IS NOT DISTINCT FROM OLD.entity_id
      AND NEW.correlation_id IS NOT DISTINCT FROM OLD.correlation_id
      AND NEW.ip_address IS NOT DISTINCT FROM OLD.ip_address
      AND NEW.user_agent IS NOT DISTINCT FROM OLD.user_agent
      AND NEW.metadata IS NOT DISTINCT FROM OLD.metadata
      AND NEW.before_hash IS NOT DISTINCT FROM OLD.before_hash
      AND NEW.after_hash IS NOT DISTINCT FROM OLD.after_hash
      AND NEW.webhook_provider IS NOT DISTINCT FROM OLD.webhook_provider
      AND NEW.webhook_event_id IS NOT DISTINCT FROM OLD.webhook_event_id
      AND NEW.webhook_signature_valid IS NOT DISTINCT FROM OLD.webhook_signature_valid
      AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
      AND NEW.actor_user_id IS NULL
      AND OLD.actor_user_id IS NOT NULL
    THEN
      RETURN NEW;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'audit_archive_batches' AND TG_OP = 'UPDATE' THEN
    IF NEW.id IS NOT DISTINCT FROM OLD.id
      AND NEW.batch_key IS NOT DISTINCT FROM OLD.batch_key
      AND NEW.source IS NOT DISTINCT FROM OLD.source
      AND NEW.sequence IS NOT DISTINCT FROM OLD.sequence
      AND NEW.first_record_id IS NOT DISTINCT FROM OLD.first_record_id
      AND NEW.last_record_id IS NOT DISTINCT FROM OLD.last_record_id
      AND NEW.record_count IS NOT DISTINCT FROM OLD.record_count
      AND NEW.prev_hash IS NOT DISTINCT FROM OLD.prev_hash
      AND NEW.batch_hash IS NOT DISTINCT FROM OLD.batch_hash
      AND NEW.manifest_hash IS NOT DISTINCT FROM OLD.manifest_hash
      AND NEW.records_key IS NOT DISTINCT FROM OLD.records_key
      AND NEW.manifest_key IS NOT DISTINCT FROM OLD.manifest_key
      AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
    THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'audit records are append-only'
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION faithsouls_forbid_audit_truncate()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('is_superuser') = 'on' THEN
    RETURN NULL;
  END IF;
  RAISE EXCEPTION 'audit records are append-only'
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_church_donation_methods ON church_donation_methods;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_church_donation_methods
AFTER INSERT OR UPDATE OR DELETE ON church_donation_methods
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_church_donation_profiles ON church_donation_profiles;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_church_donation_profiles
AFTER INSERT OR UPDATE OR DELETE ON church_donation_profiles
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_donations ON donations;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_donations
AFTER INSERT OR UPDATE OR DELETE ON donations
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_donation_campaigns ON donation_campaigns;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_donation_campaigns
AFTER INSERT OR UPDATE OR DELETE ON donation_campaigns
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_donation_campaign_methods ON donation_campaign_methods;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_donation_campaign_methods
AFTER INSERT OR UPDATE OR DELETE ON donation_campaign_methods
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_donation_verification_events ON donation_verification_events;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_donation_verification_events
AFTER INSERT OR UPDATE OR DELETE ON donation_verification_events
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_stored_objects ON stored_objects;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_stored_objects
AFTER INSERT OR UPDATE OR DELETE ON stored_objects
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_subscriptions ON subscriptions;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_subscriptions
AFTER INSERT OR UPDATE OR DELETE ON subscriptions
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_billing_receipts ON billing_receipts;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_billing_receipts
AFTER INSERT OR UPDATE OR DELETE ON billing_receipts
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_security_events ON security_events;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_security_events
AFTER INSERT ON security_events
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_protect_security_events ON security_events;
--> statement-breakpoint
CREATE TRIGGER faithsouls_protect_security_events
BEFORE UPDATE OR DELETE ON security_events
FOR EACH ROW EXECUTE PROCEDURE faithsouls_forbid_audit_mutation();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_protect_security_events_truncate ON security_events;
--> statement-breakpoint
CREATE TRIGGER faithsouls_protect_security_events_truncate
BEFORE TRUNCATE ON security_events
FOR EACH STATEMENT EXECUTE PROCEDURE faithsouls_forbid_audit_truncate();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_protect_database_audit_log ON database_audit_log;
--> statement-breakpoint
CREATE TRIGGER faithsouls_protect_database_audit_log
BEFORE UPDATE OR DELETE ON database_audit_log
FOR EACH ROW EXECUTE PROCEDURE faithsouls_forbid_audit_mutation();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_protect_database_audit_log_truncate ON database_audit_log;
--> statement-breakpoint
CREATE TRIGGER faithsouls_protect_database_audit_log_truncate
BEFORE TRUNCATE ON database_audit_log
FOR EACH STATEMENT EXECUTE PROCEDURE faithsouls_forbid_audit_truncate();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_protect_audit_archive_batches ON audit_archive_batches;
--> statement-breakpoint
CREATE TRIGGER faithsouls_protect_audit_archive_batches
BEFORE UPDATE OR DELETE ON audit_archive_batches
FOR EACH ROW EXECUTE PROCEDURE faithsouls_forbid_audit_mutation();
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE security_events FROM PUBLIC;
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE database_audit_log FROM PUBLIC;
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_archive_batches FROM PUBLIC;
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE database_audit_log FROM PUBLIC;
