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

test("financial approval, privilege isolation, anomalies, and incidents", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const table = await client.query(
    `select 1 from information_schema.tables where table_name = 'financial_change_requests'`
  );
  assert.equal(table.rowCount, 1);

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  t.after(async () => {
    if (orgIds.length > 0) {
      await client.query(
        `delete from financial_change_requests where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from security_events where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(
        `delete from security_events
         where event_type = 'security.anomaly.detected'
           and metadata ->> 'groupKey' like $1`,
        [`failed_step_up:%`]
      );
      await client.query(
        `delete from church_donation_methods where organization_id = any($1::uuid[])`,
        [orgIds]
      );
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
    await client.query(`delete from security_incidents where title like $1`, [
      `Phase7 ${stamp}%`,
    ]);
    if (userIds.length > 0) {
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
       values ($1, $2, 'Sec', $3, $4) returning id, clerk_id, email`,
      [`${label}-${stamp}@phase7.test`, `p7_${label}_${stamp}`, label, platformRole]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await createUser("owner");
  const admin = await createUser("admin");
  const outsider = await createUser("outsider");
  const superAdmin = await createUser("super", "super_admin");

  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Phase7 ${stamp}`, owner.id]
  );
  const orgId = org.rows[0].id as string;
  orgIds.push(orgId);
  const otherOrg = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Phase7 other ${stamp}`, outsider.id]
  );
  orgIds.push(otherOrg.rows[0].id);
  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgId, `p7-${stamp}`, `p7-${stamp}`]
  );
  const churchId = church.rows[0].id as string;
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active'), ($1, $3, 'org_admin', 'active')`,
    [orgId, owner.id, admin.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [orgId, churchId, admin.id]
  );
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [otherOrg.rows[0].id, outsider.id]
  );

  const { saveReceivingMethod } = await import(
    "../src/lib/donations/church-receiving-actions.ts"
  );
  const { submitReceivingMethodChange, decideFinancialChange } = await import(
    "../src/lib/security/financial-change.ts"
  );
  const { requireServerStepUp } = await import("../src/lib/security/step-up.ts");
  const { detectSecurityAnomalies } = await import(
    "../src/lib/security/anomaly-detection.ts"
  );
  const { createSecurityIncident, listSecurityIncidents } = await import(
    "../src/lib/security/incidents.ts"
  );

  currentClerkId = owner.clerk_id;
  factorVerificationAge = null;
  const missingStepUp = await saveReceivingMethod({
    churchId,
    method: "upi_id",
    enabled: true,
    displayName: "Church UPI",
    upiId: "church@okhdfcbank",
    mfaVerified: true,
  });
  assert.equal(
    Boolean(
      missingStepUp &&
        typeof missingStepUp === "object" &&
        "clerk_error" in missingStepUp
    ),
    true
  );
  const blocked = await client.query(
    `select 1 from church_donation_methods where church_id = $1`,
    [churchId]
  );
  assert.equal(blocked.rowCount, 0);

  factorVerificationAge = [20, -1];
  await assert.rejects(
    () =>
      requireServerStepUp({
        clerkId: owner.clerk_id,
        operation: "receiving_method_change",
        churchId,
        clientMfaVerified: true,
      }),
    /Confirm your identity/
  );

  factorVerificationAge = [1, -1];
  await requireServerStepUp({
    clerkId: owner.clerk_id,
    operation: "receiving_method_change",
    churchId,
  });

  const pending = await submitReceivingMethodChange({
    clerkId: owner.clerk_id,
    churchId,
    method: "upi_id",
    enabled: true,
    displayName: "Church UPI",
    upiId: "church@okhdfcbank",
  });
  assert.equal(pending.pendingApproval, true);
  const methods = await client.query(
    `select upi_id from church_donation_methods where church_id = $1`,
    [churchId]
  );
  assert.equal(methods.rowCount, 0);

  await assert.rejects(
    () =>
      decideFinancialChange({
        clerkId: owner.clerk_id,
        requestId: pending.requestId!,
        decision: "approve",
      }),
    /cannot approve/
  );
  currentClerkId = outsider.clerk_id;
  await assert.rejects(
    () =>
      decideFinancialChange({
        clerkId: outsider.clerk_id,
        requestId: pending.requestId!,
        decision: "approve",
      }),
    /do not have access/
  );

  currentClerkId = admin.clerk_id;
  await decideFinancialChange({
    clerkId: admin.clerk_id,
    requestId: pending.requestId!,
    decision: "approve",
  });
  const saved = await client.query(
    `select upi_id from church_donation_methods where church_id = $1 and method = 'upi_id'`,
    [churchId]
  );
  assert.equal(saved.rows[0].upi_id, "church@okhdfcbank");
  await assert.rejects(
    () =>
      decideFinancialChange({
        clerkId: admin.clerk_id,
        requestId: pending.requestId!,
        decision: "approve",
      }),
    /no longer pending/
  );

  currentClerkId = owner.clerk_id;
  const second = await submitReceivingMethodChange({
    clerkId: owner.clerk_id,
    churchId,
    method: "upi_id",
    enabled: true,
    displayName: "Church UPI",
    upiId: "church2@okhdfcbank",
  });
  assert.equal(second.pendingApproval, true);
  await client.query(
    `update financial_change_requests set expires_at = now() - interval '1 minute' where id = $1`,
    [second.requestId]
  );
  currentClerkId = admin.clerk_id;
  await assert.rejects(
    () =>
      decideFinancialChange({
        clerkId: admin.clerk_id,
        requestId: second.requestId!,
        decision: "approve",
      }),
    /expired|no longer pending/
  );
  const unchanged = await client.query(
    `select upi_id from church_donation_methods where church_id = $1 and method = 'upi_id'`,
    [churchId]
  );
  assert.equal(unchanged.rows[0].upi_id, "church@okhdfcbank");

  await client.query(
    `delete from security_events
     where actor_user_id = $1 and event_type = 'authentication.step_up.failed'`,
    [owner.id]
  );
  for (let i = 0; i < 4; i += 1) {
    await client.query(
      `insert into security_events (
         event_type, category, severity, outcome, actor_kind, actor_user_id,
         organization_id, church_id, correlation_id, metadata
       ) values (
         'authentication.step_up.failed', 'authentication', 'important', 'failed', 'user', $1,
         $2, $3, $4, '{}'::jsonb
       )`,
      [owner.id, orgId, churchId, `corr-step-${stamp}-${i}`]
    );
  }
  await detectSecurityAnomalies();
  const four = await client.query(
    `select 1 from security_events
     where event_type = 'security.anomaly.detected'
       and metadata ->> 'ruleId' = 'failed_step_up'
       and metadata ->> 'groupKey' like $1`,
    [`failed_step_up:${owner.id}:%`]
  );
  assert.equal(four.rowCount, 0);

  await client.query(
    `insert into security_events (
       event_type, category, severity, outcome, actor_kind, actor_user_id,
       organization_id, church_id, correlation_id, metadata
     ) values (
       'authentication.step_up.failed', 'authentication', 'important', 'failed', 'user', $1,
       $2, $3, $4, '{}'::jsonb
     )`,
    [owner.id, orgId, churchId, `corr-step-${stamp}-4`]
  );
  await detectSecurityAnomalies();
  const five = await client.query(
    `select metadata from security_events
     where event_type = 'security.anomaly.detected'
       and metadata ->> 'ruleId' = 'failed_step_up'
       and metadata ->> 'groupKey' like $1`,
    [`failed_step_up:${owner.id}:%`]
  );
  assert.equal(five.rowCount, 1);
  await detectSecurityAnomalies();
  const grouped = await client.query(
    `select 1 from security_events
     where event_type = 'security.anomaly.detected'
       and metadata ->> 'ruleId' = 'failed_step_up'
       and metadata ->> 'groupKey' like $1`,
    [`failed_step_up:${owner.id}:%`]
  );
  assert.equal(grouped.rowCount, 1);

  currentClerkId = superAdmin.clerk_id;
  const incident = await createSecurityIncident({
    clerkId: superAdmin.clerk_id,
    title: `Phase7 ${stamp} receiving review`,
    classification: "financial",
    severity: "high",
    organizationId: orgId,
    churchId,
  });
  const listed = await listSecurityIncidents(superAdmin.clerk_id);
  assert.equal(listed.some((row) => row.id === incident.id), true);
  await assert.rejects(() => listSecurityIncidents(owner.clerk_id), /Super Admin/);
  await assert.rejects(() => listSecurityIncidents(outsider.clerk_id), /Super Admin/);
});
