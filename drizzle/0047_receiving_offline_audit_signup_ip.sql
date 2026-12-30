-- Additive remediation: offline receiving-method approvals, signup IP columns,
-- and database audit triggers for remaining sensitive tables.
-- Do not apply this migration automatically against Production.
-- Rollback: drop the new triggers/functions, drop signup IP columns, and
-- restore the previous change_type check only after confirming no 'offline' rows exist.
-- Historical audit rows are not rewritten. Existing 0045 append-only protections
-- on security_events, database_audit_log, and audit_archive_batches are unchanged.

ALTER TABLE "financial_change_requests"
  DROP CONSTRAINT IF EXISTS "financial_change_requests_change_type_check";
--> statement-breakpoint
ALTER TABLE "financial_change_requests"
  ADD CONSTRAINT "financial_change_requests_change_type_check"
  CHECK ("change_type" in ('bank_transfer', 'upi_id', 'upi_qr', 'qr_remove', 'offline'));
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "signup_ip" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "signup_ip_captured_at" timestamp with time zone;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION faithsouls_audit_users_platform_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  safe_before jsonb;
  safe_after jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.platform_role IS DISTINCT FROM 'super_admin' THEN
      RETURN NEW;
    END IF;
    safe_after := jsonb_build_object(
      'id', NEW.id,
      'platform_role', NEW.platform_role
    );
    INSERT INTO database_audit_log (
      table_name, operation, row_pk, organization_id, church_id,
      db_role, session_role, application_name, client_addr, txid,
      before_hash, after_hash, safe_before, safe_after
    ) VALUES (
      'users', TG_OP, NEW.id::text, NEW.organization_id, NEW.active_church_id,
      current_user, session_user, current_setting('application_name', true),
      inet_client_addr()::text, txid_current(),
      NULL, faithsouls_sha256_hex(safe_after::text), NULL, safe_after
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.platform_role IS NOT DISTINCT FROM OLD.platform_role THEN
      RETURN NEW;
    END IF;
    safe_before := jsonb_build_object(
      'id', OLD.id,
      'platform_role', OLD.platform_role
    );
    safe_after := jsonb_build_object(
      'id', NEW.id,
      'platform_role', NEW.platform_role
    );
    INSERT INTO database_audit_log (
      table_name, operation, row_pk, organization_id, church_id,
      db_role, session_role, application_name, client_addr, txid,
      before_hash, after_hash, safe_before, safe_after
    ) VALUES (
      'users', TG_OP, NEW.id::text,
      COALESCE(NEW.organization_id, OLD.organization_id),
      COALESCE(NEW.active_church_id, OLD.active_church_id),
      current_user, session_user, current_setting('application_name', true),
      inet_client_addr()::text, txid_current(),
      faithsouls_sha256_hex(safe_before::text), faithsouls_sha256_hex(safe_after::text),
      safe_before, safe_after
    );
    RETURN NEW;
  END IF;

  RETURN NULL;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_financial_change_requests ON financial_change_requests;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_financial_change_requests
AFTER INSERT OR UPDATE OR DELETE ON financial_change_requests
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_church_memberships ON church_memberships;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_church_memberships
AFTER INSERT OR UPDATE OR DELETE ON church_memberships
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_organization_memberships ON organization_memberships;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_organization_memberships
AFTER INSERT OR UPDATE OR DELETE ON organization_memberships
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_invitations ON invitations;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_invitations
AFTER INSERT OR UPDATE OR DELETE ON invitations
FOR EACH ROW EXECUTE PROCEDURE faithsouls_write_database_audit();
--> statement-breakpoint
DROP TRIGGER IF EXISTS faithsouls_audit_users_platform_role ON users;
--> statement-breakpoint
CREATE TRIGGER faithsouls_audit_users_platform_role
AFTER INSERT OR UPDATE ON users
FOR EACH ROW EXECUTE PROCEDURE faithsouls_audit_users_platform_role();
