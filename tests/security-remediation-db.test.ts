import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mock } from "node:test";
import test from "node:test";
import pg from "pg";

import { normalizeDatabaseUrl } from "../src/db/normalize-database-url.ts";

function loadEnv(path: string, override: boolean) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (override || process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv(".env", false);
loadEnv(".env.local", true);
process.env.DONATION_FIELD_KEY = "test-donation-field-key";
process.env.VERCEL = "1";
process.env.FAITHSOULS_TRUST_PROXY_HEADERS = "1";

const databaseUrl = process.env.DATABASE_URL ?? "";
const databaseName = new URL(databaseUrl || "postgres:///missing").pathname.replace(
  /^\//,
  ""
);

let currentClerkId: string | null = null;
let factorVerificationAge: [number, number] | null = [1, -1];

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({
      userId: currentClerkId,
      factorVerificationAge,
      sessionClaims: { fva: factorVerificationAge },
    }),
    verifyToken: async () => ({ sub: currentClerkId, fva: factorVerificationAge }),
    reverificationError: (level: string) => ({ clerk_error: "reverification", level }),
  },
});

mock.module(new URL("../src/lib/storage/s3.ts", import.meta.url).href, {
  namedExports: {
    putObjectBytes: async () => undefined,
    deleteStoredObject: async () => "deleted",
    createPresignedGetUrl: async () => "https://example.test/qr",
    createPresignedPutUrl: async () => "https://example.test/put",
    getS3Client: () => ({}),
    getS3Bucket: () => "test-bucket",
    headStoredObject: async () => ({ ContentLength: 32 }),
    readObject: async () => ({}),
    readObjectPrefix: async () => Buffer.alloc(0),
    readObjectSha256: async () => "a".repeat(64),
  },
});

test("receiving-method approval, atomic execution, audit, signup IP, and outbox isolation", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  t.after(async () => {
    await client.query(`drop trigger if exists fail_outbox_insert on security_notification_outbox`);
    await client.query(`drop function if exists faithsouls_fail_outbox_insert()`);
    if (orgIds.length > 0) {
      await client.query(
        `delete from financial_change_requests where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from security_notification_outbox where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from security_events where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(
        `delete from church_donation_methods where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from invitations where organization_id = any($1::uuid[])`, [orgIds]);
      await client.query(`delete from church_memberships where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(
        `delete from organization_memberships where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from churches where organization_id = any($1::uuid[])`, [orgIds]);
      await client.query(`delete from organizations where id = any($1::uuid[])`, [orgIds]);
    }
    if (userIds.length > 0) {
      await client.query(`delete from security_events where actor_user_id = any($1::uuid[])`, [
        userIds,
      ]);
      await client.query(`delete from users where id = any($1::uuid[])`, [userIds]);
    }
    await client.end();
    try {
      const { getPool } = await import("../src/db/index.ts");
      await getPool().end().catch(() => undefined);
    } catch {
      // Pool may not have opened.
    }
  });

  async function createUser(label: string, platformRole = "user") {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name, platform_role)
       values ($1, $2, 'Rem', $3, $4) returning id, clerk_id, email`,
      [`${label}-${stamp}@remediation.test`, `rem_${label}_${stamp}`, label, platformRole]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await createUser("owner");
  const admin = await createUser("admin");
  const outsider = await createUser("outsider");
  const solo = await createUser("solo");
  const superAdmin = await createUser("super", "super_admin");

  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Remediation ${stamp}`, owner.id]
  );
  const orgId = org.rows[0].id as string;
  orgIds.push(orgId);
  const soloOrg = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Remediation solo ${stamp}`, solo.id]
  );
  orgIds.push(soloOrg.rows[0].id);
  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgId, `rem-${stamp}`, `rem-${stamp}`]
  );
  const churchId = church.rows[0].id as string;
  const soloChurch = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [soloOrg.rows[0].id, `rem-solo-${stamp}`, `rem-solo-${stamp}`]
  );
  const soloChurchId = soloChurch.rows[0].id as string;

  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active'), ($1, $3, 'org_admin', 'active')`,
    [orgId, owner.id, admin.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active'), ($1, $2, $4, 'church_admin', 'active')`,
    [orgId, churchId, owner.id, admin.id]
  );
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [soloOrg.rows[0].id, solo.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [soloOrg.rows[0].id, soloChurchId, solo.id]
  );

  const { submitReceivingMethodChange, decideFinancialChange } = await import(
    "../src/lib/security/financial-change.ts"
  );
  const { captureSignupIp } = await import("../src/lib/audit/signup-ip.ts");
  const { recordClientConnection } = await import(
    "../src/lib/audit/record-client-connection.ts"
  );
  const { recordSecurityEvent } = await import("../src/lib/security/record-event.ts");
  const { db } = await import("../src/db/index.ts");
  const { mapAppUserToProfile, getAppUserByClerkId } = await import(
    "../src/lib/postgres/app-user.ts"
  );
  const { getSecurityDashboardEvent } = await import(
    "../src/lib/security/dashboard-query.ts"
  );

  currentClerkId = outsider.clerk_id;
  await assert.rejects(
    () =>
      submitReceivingMethodChange({
        clerkId: outsider.clerk_id,
        churchId,
        method: "offline",
        enabled: true,
        displayName: "Offline",
      }),
    /do not have access/
  );

  currentClerkId = owner.clerk_id;
  for (const method of ["bank_transfer", "upi_id", "upi_qr", "offline"] as const) {
    const pending = await submitReceivingMethodChange({
      clerkId: owner.clerk_id,
      churchId,
      method,
      enabled: true,
      displayName: method === "upi_qr" ? "QR" : "Church method",
      upiId: method === "upi_id" ? "church@okhdfcbank" : undefined,
      accountHolderName: method === "bank_transfer" ? "Church" : undefined,
      bankName: method === "bank_transfer" ? "HDFC" : undefined,
      accountNumber: method === "bank_transfer" ? "123456789012" : undefined,
      ifscCode: method === "bank_transfer" ? "HDFC0001234" : undefined,
    });
    assert.equal(pending.pendingApproval, true, method);
    const live = await client.query(
      `select 1 from church_donation_methods where church_id = $1 and method = $2`,
      [churchId, method]
    );
    assert.equal(live.rowCount, 0, method);
    await client.query(
      `update financial_change_requests set status = 'rejected', payload_ciphertext = 'rejected'
       where id = $1`,
      [pending.requestId]
    );
  }

  currentClerkId = solo.clerk_id;
  const exception = await submitReceivingMethodChange({
    clerkId: solo.clerk_id,
    churchId: soloChurchId,
    method: "offline",
    enabled: true,
    displayName: "Offline desk",
  });
  assert.equal(exception.pendingApproval, false);
  const exceptionRow = await client.query(
    `select single_admin_exception, status, change_type
     from financial_change_requests
     where church_id = $1
     order by created_at desc
     limit 1`,
    [soloChurchId]
  );
  assert.equal(exceptionRow.rows[0].single_admin_exception, true);
  assert.equal(exceptionRow.rows[0].status, "executed");
  assert.equal(exceptionRow.rows[0].change_type, "offline");
  const exceptionEvent = await client.query(
    `select metadata from security_events
     where church_id = $1 and event_type = 'donation.receiving.single_admin_exception'`,
    [soloChurchId]
  );
  assert.equal(exceptionEvent.rowCount, 1);
  assert.equal(exceptionEvent.rows[0].metadata.singleAdminException, true);

  currentClerkId = owner.clerk_id;
  const approvePending = await submitReceivingMethodChange({
    clerkId: owner.clerk_id,
    churchId,
    method: "upi_id",
    enabled: true,
    displayName: "Church UPI",
    upiId: "approve@okhdfcbank",
  });
  currentClerkId = admin.clerk_id;
  const first = decideFinancialChange({
    clerkId: admin.clerk_id,
    requestId: approvePending.requestId!,
    decision: "approve",
  });
  const second = decideFinancialChange({
    clerkId: admin.clerk_id,
    requestId: approvePending.requestId!,
    decision: "approve",
  });
  const settled = await Promise.allSettled([first, second]);
  assert.equal(settled.filter((item) => item.status === "fulfilled").length, 1);
  const executed = await client.query(
    `select status from financial_change_requests where id = $1`,
    [approvePending.requestId]
  );
  assert.equal(executed.rows[0].status, "executed");

  currentClerkId = owner.clerk_id;
  const rollbackPending = await submitReceivingMethodChange({
    clerkId: owner.clerk_id,
    churchId,
    method: "upi_id",
    enabled: true,
    displayName: "Church UPI",
    upiId: "rollback@okhdfcbank",
  });
  await client.query(
    `update financial_change_requests set payload_ciphertext = 'not-valid' where id = $1`,
    [rollbackPending.requestId]
  );
  currentClerkId = admin.clerk_id;
  await assert.rejects(() =>
    decideFinancialChange({
      clerkId: admin.clerk_id,
      requestId: rollbackPending.requestId!,
      decision: "approve",
    })
  );
  const rolled = await client.query(
    `select status from financial_change_requests where id = $1`,
    [rollbackPending.requestId]
  );
  assert.equal(rolled.rows[0].status, "pending");
  const stillOld = await client.query(
    `select upi_id from church_donation_methods where church_id = $1 and method = 'upi_id'`,
    [churchId]
  );
  assert.equal(stillOld.rows[0].upi_id, "approve@okhdfcbank");

  await client.query(`
    create or replace function faithsouls_fail_outbox_insert()
    returns trigger language plpgsql as $$
    begin
      raise exception 'forced outbox failure';
    end;
    $$;
  `);
  await client.query(`
    create trigger fail_outbox_insert
    before insert on security_notification_outbox
    for each row execute procedure faithsouls_fail_outbox_insert();
  `);
  currentClerkId = superAdmin.clerk_id;
  const recorded = await recordSecurityEvent(db, {
    eventType: "donation.receiving.single_admin_exception",
    category: "receiving_details",
    severity: "high",
    outcome: "success",
    actor: { source: "authenticated", clerkId: superAdmin.clerk_id },
    organizationId: orgId,
    churchId,
    entityType: "church",
    entityId: churchId,
    metadata: { reason: "outbox_failure_regression" },
  });
  const retained = await client.query(`select id from security_events where id = $1`, [
    recorded.id,
  ]);
  assert.equal(retained.rowCount, 1);
  await client.query(`drop trigger if exists fail_outbox_insert on security_notification_outbox`);
  await client.query(`drop function if exists faithsouls_fail_outbox_insert()`);

  await client.query(
    `update church_memberships set role = 'member' where church_id = $1 and user_id = $2`,
    [churchId, admin.id]
  );
  const membershipAudit = await client.query(
    `select 1 from database_audit_log
     where table_name = 'church_memberships' and church_id = $1`,
    [churchId]
  );
  assert.equal((membershipAudit.rowCount ?? 0) > 0, true);
  await client.query(`update users set platform_role = 'super_admin' where id = $1`, [
    owner.id,
  ]);
  const roleAudit = await client.query(
    `select safe_after from database_audit_log
     where table_name = 'users' and row_pk = $1
     order by occurred_at desc limit 1`,
    [owner.id]
  );
  assert.equal(roleAudit.rows[0].safe_after.platform_role, "super_admin");
  await client.query(`update users set platform_role = 'user' where id = $1`, [owner.id]);

  const signupUser = await createUser("signup");
  currentClerkId = signupUser.clerk_id;
  const request = new Request("https://example.test/api/auth/complete-session", {
    headers: {
      "x-vercel-forwarded-for": "203.0.113.44",
      "user-agent": "remediation-test",
    },
  });
  await captureSignupIp({
    user: { id: signupUser.id, clerkId: signupUser.clerk_id },
    created: true,
    request,
  });
  const captured = await client.query(
    `select signup_ip, signup_ip_captured_at from users where id = $1`,
    [signupUser.id]
  );
  assert.equal(captured.rows[0].signup_ip, "203.0.113.44");
  const later = new Request("https://example.test/api/auth/sync-profile", {
    headers: { "x-vercel-forwarded-for": "198.51.100.20" },
  });
  await captureSignupIp({
    user: { id: signupUser.id, clerkId: signupUser.clerk_id },
    created: false,
    request: later,
  });
  await recordClientConnection(later, {
    id: signupUser.id,
    organizationId: null,
    activeChurchId: null,
  });
  const unchanged = await client.query(`select signup_ip from users where id = $1`, [
    signupUser.id,
  ]);
  assert.equal(unchanged.rows[0].signup_ip, "203.0.113.44");

  const ipv6User = await createUser("ipv6");
  currentClerkId = ipv6User.clerk_id;
  await captureSignupIp({
    user: { id: ipv6User.id, clerkId: ipv6User.clerk_id },
    created: true,
    request: new Request("https://example.test", {
      headers: { "x-vercel-forwarded-for": "2001:db8::10" },
    }),
  });
  const ipv6 = await client.query(`select signup_ip from users where id = $1`, [ipv6User.id]);
  assert.equal(ipv6.rows[0].signup_ip, "2001:db8::10");

  const missingUser = await createUser("missing");
  currentClerkId = missingUser.clerk_id;
  await captureSignupIp({
    user: { id: missingUser.id, clerkId: missingUser.clerk_id },
    created: true,
    request: new Request("https://example.test", {
      headers: { "x-vercel-forwarded-for": "not-an-ip" },
    }),
  });
  const missing = await client.query(
    `select signup_ip, signup_ip_captured_at from users where id = $1`,
    [missingUser.id]
  );
  assert.equal(missing.rows[0].signup_ip, null);
  assert.ok(missing.rows[0].signup_ip_captured_at);
  const originalCapturedAt = missing.rows[0].signup_ip_captured_at;
  await captureSignupIp({
    user: { id: missingUser.id, clerkId: missingUser.clerk_id },
    request: new Request("https://example.test", {
      headers: { "x-vercel-forwarded-for": "198.51.100.77" },
    }),
  });
  const filled = await client.query(
    `select signup_ip, signup_ip_captured_at from users where id = $1`,
    [missingUser.id]
  );
  assert.equal(filled.rows[0].signup_ip, "198.51.100.77");
  assert.equal(
    new Date(filled.rows[0].signup_ip_captured_at).toISOString(),
    new Date(originalCapturedAt).toISOString()
  );
  await captureSignupIp({
    user: { id: missingUser.id, clerkId: missingUser.clerk_id },
    request: new Request("https://example.test", {
      headers: { "x-vercel-forwarded-for": "203.0.113.9" },
    }),
  });
  const unchangedFilled = await client.query(
    `select signup_ip from users where id = $1`,
    [missingUser.id]
  );
  assert.equal(unchangedFilled.rows[0].signup_ip, "198.51.100.77");

  const signupEvent = await client.query(
    `select id, ip_address from security_events
     where actor_user_id = $1 and event_type = 'authentication.signup'`,
    [signupUser.id]
  );
  assert.equal(signupEvent.rowCount, 1);
  assert.equal(signupEvent.rows[0].ip_address, "203.0.113.44");

  const profile = mapAppUserToProfile((await getAppUserByClerkId(signupUser.clerk_id))!);
  assert.equal("signupIp" in profile, false);
  assert.equal(JSON.stringify(profile).includes("203.0.113.44"), false);

  currentClerkId = owner.clerk_id;
  const churchViewer = {
    userId: owner.id,
    clerkId: owner.clerk_id,
    audience: "church_admin" as const,
    organizationId: orgId,
    churchIds: [churchId],
  };
  const hidden = await getSecurityDashboardEvent(churchViewer, signupEvent.rows[0].id);
  assert.equal(hidden, null);

  currentClerkId = superAdmin.clerk_id;
  const superViewer = {
    userId: superAdmin.id,
    clerkId: superAdmin.clerk_id,
    audience: "super_admin" as const,
    organizationId: null,
    churchIds: [],
  };
  const visible = await getSecurityDashboardEvent(superViewer, signupEvent.rows[0].id);
  assert.equal(visible?.eventType, "authentication.signup");
  assert.equal(visible?.ipAddress, "203.0.113.44");
});
