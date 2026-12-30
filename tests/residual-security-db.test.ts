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

test("concurrent receiving changes serialize and signup-IP persist failure is recorded", async (t) => {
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
    await client.query(`drop trigger if exists fail_signup_ip_persist on users`);
    await client.query(`drop function if exists faithsouls_fail_signup_ip_persist()`);
    if (orgIds.length > 0) {
      await client.query(
        `delete from financial_change_requests where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(
        `delete from security_notification_outbox where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from security_events where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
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
    if (userIds.length > 0) {
      await client.query(
        `delete from security_notification_outbox where recipient_user_id = any($1::uuid[])`,
        [userIds]
      );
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
       values ($1, $2, 'Res', $3, $4) returning id, clerk_id, email`,
      [`${label}-${stamp}@residual.test`, `res_${label}_${stamp}`, label, platformRole]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await createUser("owner");
  const admin = await createUser("admin");
  const solo = await createUser("solo");
  const superAdmin = await createUser("super", "super_admin");
  const signupUser = await createUser("signup");

  const dualOrg = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Residual dual ${stamp}`, owner.id]
  );
  const dualOrgId = dualOrg.rows[0].id as string;
  orgIds.push(dualOrgId);
  const soloOrg = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Residual solo ${stamp}`, solo.id]
  );
  const soloOrgId = soloOrg.rows[0].id as string;
  orgIds.push(soloOrgId);

  const dualChurch = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [dualOrgId, `res-dual-${stamp}`, `res-dual-${stamp}`]
  );
  const dualChurchId = dualChurch.rows[0].id as string;
  const soloChurch = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [soloOrgId, `res-solo-${stamp}`, `res-solo-${stamp}`]
  );
  const soloChurchId = soloChurch.rows[0].id as string;

  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active'), ($1, $3, 'org_admin', 'active')`,
    [dualOrgId, owner.id, admin.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active'), ($1, $2, $4, 'church_admin', 'active')`,
    [dualOrgId, dualChurchId, owner.id, admin.id]
  );
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [soloOrgId, solo.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [soloOrgId, soloChurchId, solo.id]
  );

  const { submitReceivingMethodChange } = await import(
    "../src/lib/security/financial-change.ts"
  );
  const { captureSignupIp } = await import("../src/lib/audit/signup-ip.ts");

  currentClerkId = solo.clerk_id;
  const firstUpi = "solo-one@okhdfcbank";
  const secondUpi = "solo-two@okhdfcbank";
  const soloSettled = await Promise.allSettled([
    submitReceivingMethodChange({
      clerkId: solo.clerk_id,
      churchId: soloChurchId,
      method: "upi_id",
      enabled: true,
      displayName: "Solo UPI one",
      upiId: firstUpi,
    }),
    submitReceivingMethodChange({
      clerkId: solo.clerk_id,
      churchId: soloChurchId,
      method: "upi_id",
      enabled: true,
      displayName: "Solo UPI two",
      upiId: secondUpi,
    }),
  ]);
  assert.equal(
    soloSettled.filter((item) => item.status === "fulfilled").length,
    2,
    soloSettled
      .filter((item) => item.status === "rejected")
      .map((item) => (item.status === "rejected" ? String(item.reason) : ""))
      .join("; ")
  );
  for (const item of soloSettled) {
    assert.equal(item.status, "fulfilled");
    if (item.status === "fulfilled") {
      assert.equal(item.value.pendingApproval, false);
    }
  }

  const liveSolo = await client.query(
    `select upi_id, enabled from church_donation_methods
     where church_id = $1 and method = 'upi_id'`,
    [soloChurchId]
  );
  assert.equal(liveSolo.rowCount, 1);
  assert.equal(liveSolo.rows[0].enabled, true);
  assert.ok([firstUpi, secondUpi].includes(liveSolo.rows[0].upi_id));

  const soloRequests = await client.query(
    `select status, single_admin_exception, change_type
     from financial_change_requests
     where church_id = $1
     order by created_at`,
    [soloChurchId]
  );
  assert.equal(soloRequests.rowCount, 2);
  for (const row of soloRequests.rows) {
    assert.equal(row.status, "executed");
    assert.equal(row.single_admin_exception, true);
    assert.equal(row.change_type, "upi_id");
  }
  const soloEvents = await client.query(
    `select id from security_events
     where church_id = $1 and event_type = 'donation.receiving.single_admin_exception'`,
    [soloChurchId]
  );
  assert.equal(soloEvents.rowCount, 2);

  currentClerkId = owner.clerk_id;
  const dualSettled = await Promise.allSettled([
    submitReceivingMethodChange({
      clerkId: owner.clerk_id,
      churchId: dualChurchId,
      method: "upi_id",
      enabled: true,
      displayName: "Dual UPI one",
      upiId: "dual-one@okhdfcbank",
    }),
    submitReceivingMethodChange({
      clerkId: owner.clerk_id,
      churchId: dualChurchId,
      method: "upi_id",
      enabled: true,
      displayName: "Dual UPI two",
      upiId: "dual-two@okhdfcbank",
    }),
  ]);
  const dualFulfilled = dualSettled.filter((item) => item.status === "fulfilled");
  const dualRejected = dualSettled.filter((item) => item.status === "rejected");
  assert.equal(dualFulfilled.length, 1);
  assert.equal(dualRejected.length, 1);
  if (dualFulfilled[0]?.status === "fulfilled") {
    assert.equal(dualFulfilled[0].value.pendingApproval, true);
  }
  if (dualRejected[0]?.status === "rejected") {
    assert.match(String(dualRejected[0].reason), /already waiting for approval/);
  }

  const liveDual = await client.query(
    `select 1 from church_donation_methods where church_id = $1`,
    [dualChurchId]
  );
  assert.equal(liveDual.rowCount, 0);
  const dualPending = await client.query(
    `select status from financial_change_requests where church_id = $1`,
    [dualChurchId]
  );
  assert.equal(dualPending.rowCount, 1);
  assert.equal(dualPending.rows[0].status, "pending");
  const dualExecuted = await client.query(
    `select 1 from financial_change_requests
     where church_id = $1 and status = 'executed'`,
    [dualChurchId]
  );
  assert.equal(dualExecuted.rowCount, 0);

  await client.query(`
    create or replace function faithsouls_fail_signup_ip_persist()
    returns trigger language plpgsql as $$
    begin
      if new.signup_ip_captured_at is distinct from old.signup_ip_captured_at
         or new.signup_ip is distinct from old.signup_ip then
        raise exception 'forced signup ip persist failure';
      end if;
      return new;
    end;
    $$;
  `);
  await client.query(`
    create trigger fail_signup_ip_persist
    before update on users
    for each row execute procedure faithsouls_fail_signup_ip_persist();
  `);

  currentClerkId = signupUser.clerk_id;
  await captureSignupIp({
    user: { id: signupUser.id, clerkId: signupUser.clerk_id },
    created: true,
    request: new Request("https://example.test/api/auth/complete-session", {
      headers: { "x-vercel-forwarded-for": "203.0.113.91" },
    }),
  });

  await client.query(`drop trigger if exists fail_signup_ip_persist on users`);
  await client.query(`drop function if exists faithsouls_fail_signup_ip_persist()`);

  const persisted = await client.query(
    `select signup_ip, signup_ip_captured_at from users where id = $1`,
    [signupUser.id]
  );
  assert.equal(persisted.rows[0].signup_ip, null);
  assert.equal(persisted.rows[0].signup_ip_captured_at, null);

  const failedEvent = await client.query(
    `select id, severity, outcome, metadata, ip_address
     from security_events
     where actor_user_id = $1 and event_type = 'authentication.signup'`,
    [signupUser.id]
  );
  assert.equal(failedEvent.rowCount, 1);
  assert.equal(failedEvent.rows[0].severity, "high");
  assert.equal(failedEvent.rows[0].outcome, "failed");
  assert.equal(failedEvent.rows[0].metadata.reason, "signup_ip_persist_failed");
  assert.equal(failedEvent.rows[0].ip_address, "203.0.113.91");

  const outbox = await client.query(
    `select recipient_user_id, audience, channel, status
     from security_notification_outbox
     where security_event_id = $1`,
    [failedEvent.rows[0].id]
  );
  assert.equal((outbox.rowCount ?? 0) > 0, true);
  assert.equal(
    outbox.rows.every((row) => row.audience === "super_admin"),
    true
  );
  assert.equal(
    outbox.rows.some((row) => row.recipient_user_id === superAdmin.id),
    true
  );
  assert.equal(
    outbox.rows.some((row) => row.channel === "email"),
    true
  );
});
