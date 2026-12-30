import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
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

const databaseUrl = process.env.DATABASE_URL ?? "";
const databaseName = new URL(databaseUrl || "postgres:///missing").pathname.replace(
  /^\//,
  ""
);

test("database audit triggers capture safe financial mutations", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const table = await client.query(
    `select 1 from information_schema.tables where table_name = 'database_audit_log'`
  );
  assert.equal(table.rowCount, 1);

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const roleName = `faithsouls_app_p6_${stamp}`;

  t.after(async () => {
    try {
      await client.query(`DROP ROLE IF EXISTS ${roleName}`);
    } catch {
      // Role cleanup is best-effort on the local test database.
    }
    if (orgIds.length > 0) {
      await client.query(
        `delete from donations where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(
        `delete from donation_campaigns where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(
        `delete from church_donation_methods where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(
        `delete from subscriptions where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from churches where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from organizations where id = any($1::uuid[])`, [orgIds]);
    }
    if (userIds.length > 0) {
      await client.query(`delete from users where id = any($1::uuid[])`, [userIds]);
    }
    await client.end();
  });

  const user = await client.query(
    `insert into users (email, clerk_id, first_name, last_name)
     values ($1, $2, 'Audit', 'Owner') returning id`,
    [`audit-${stamp}@audit.test`, `audit_${stamp}`]
  );
  userIds.push(user.rows[0].id);
  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Audit Org ${stamp}`, user.rows[0].id]
  );
  const orgId = org.rows[0].id as string;
  orgIds.push(orgId);
  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgId, `audit-${stamp}`, `audit-${stamp}`]
  );
  const churchId = church.rows[0].id as string;

  const method = await client.query(
    `insert into church_donation_methods (
       church_id, organization_id, method, enabled, display_name, upi_id,
       account_number_ciphertext, account_number_last4, ifsc_code
     ) values ($1, $2, 'upi_id', true, 'UPI', $3, $4, '6789', 'HDFC0001234')
     returning id`,
    [churchId, orgId, "church@okhdfcbank", "cipher-secret-payload"]
  );
  const methodId = method.rows[0].id as string;

  const inserted = await client.query(
    `select operation, safe_after, db_role, session_role, txid
     from database_audit_log
     where table_name = 'church_donation_methods' and row_pk = $1
     order by occurred_at desc limit 1`,
    [methodId]
  );
  assert.equal(inserted.rows[0].operation, "INSERT");
  assert.equal(inserted.rows[0].safe_after.upi_id, "[redacted]");
  assert.equal(inserted.rows[0].safe_after.account_number_ciphertext, "[redacted]");
  assert.equal(inserted.rows[0].safe_after.account_number_last4, "6789");
  assert.equal(JSON.stringify(inserted.rows[0].safe_after).includes("church@okhdfcbank"), false);
  assert.equal(JSON.stringify(inserted.rows[0].safe_after).includes("cipher-secret-payload"), false);
  assert.equal(typeof inserted.rows[0].db_role, "string");
  assert.equal(typeof inserted.rows[0].session_role, "string");
  assert.ok(inserted.rows[0].txid);

  await client.query(
    `update church_donation_methods set display_name = 'Updated UPI' where id = $1`,
    [methodId]
  );
  const updated = await client.query(
    `select operation, safe_before, safe_after
     from database_audit_log
     where table_name = 'church_donation_methods' and row_pk = $1 and operation = 'UPDATE'
     order by occurred_at desc limit 1`,
    [methodId]
  );
  assert.equal(updated.rowCount, 1);
  assert.equal(updated.rows[0].safe_before.display_name, "UPI");
  assert.equal(updated.rows[0].safe_after.display_name, "Updated UPI");

  const campaign = await client.query(
    `insert into donation_campaigns (
       organization_id, church_id, title, current_amount, target_amount
     ) values ($1, $2, $3, '0', '100') returning id`,
    [orgId, churchId, `Audit campaign ${stamp}`]
  );
  await client.query(
    `update donation_campaigns set current_amount = '25' where id = $1`,
    [campaign.rows[0].id]
  );
  const campaignAudit = await client.query(
    `select operation from database_audit_log
     where table_name = 'donation_campaigns' and row_pk = $1
     order by occurred_at`,
    [campaign.rows[0].id]
  );
  assert.deepEqual(
    campaignAudit.rows.map((row) => row.operation),
    ["INSERT", "UPDATE"]
  );

  const donation = await client.query(
    `insert into donations (
       organization_id, church_id, campaign_id, donor_name, donor_email, amount,
       currency, payment_provider, transaction_id, donor_phone, payment_reference
     ) values ($1, $2, $3, 'Secret Donor', 'donor@example.com', '25', 'INR', 'church_direct', $4, '9999988888', 'UTRSECRET123')
     returning id`,
    [orgId, churchId, campaign.rows[0].id, `txn-${stamp}`]
  );
  const donationAudit = await client.query(
    `select safe_after from database_audit_log
     where table_name = 'donations' and row_pk = $1 and operation = 'INSERT'`,
    [donation.rows[0].id]
  );
  assert.equal(donationAudit.rows[0].safe_after.donor_email, "[redacted]");
  assert.equal(donationAudit.rows[0].safe_after.donor_name, "[redacted]");
  assert.equal(donationAudit.rows[0].safe_after.payment_reference, "[redacted]");
  assert.equal(JSON.stringify(donationAudit.rows[0].safe_after).includes("donor@example.com"), false);

  await client.query(`delete from church_donation_methods where id = $1`, [methodId]);
  const deleted = await client.query(
    `select operation, safe_before from database_audit_log
     where table_name = 'church_donation_methods' and row_pk = $1 and operation = 'DELETE'`,
    [methodId]
  );
  assert.equal(deleted.rowCount, 1);
  assert.equal(deleted.rows[0].safe_before.upi_id, "[redacted]");

  const event = await client.query(
    `insert into security_events (
       event_type, category, severity, outcome, actor_kind, correlation_id, organization_id, church_id
     ) values ('audit.trigger.probe', 'audit', 'routine', 'success', 'system', $1, $2, $3)
     returning id`,
    [`audit-probe-${stamp}`, orgId, churchId]
  );
  const eventAudit = await client.query(
    `select operation from database_audit_log
     where table_name = 'security_events' and row_pk = $1`,
    [event.rows[0].id]
  );
  assert.equal(eventAudit.rows[0].operation, "INSERT");

  await client.query(`CREATE ROLE ${roleName} LOGIN PASSWORD 'phase6-test-role' NOSUPERUSER`);
  await client.query(`GRANT CONNECT ON DATABASE ebenezer_test TO ${roleName}`);
  await client.query(`GRANT USAGE ON SCHEMA public TO ${roleName}`);
  await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON security_events TO ${roleName}`);
  await client.query(`GRANT SELECT ON database_audit_log TO ${roleName}`);

  const limitedUrl = new URL(normalizeDatabaseUrl(databaseUrl));
  limitedUrl.username = roleName;
  limitedUrl.password = "phase6-test-role";
  const limited = new pg.Client({ connectionString: limitedUrl.toString() });
  await limited.connect();
  await assert.rejects(
    () =>
      limited.query(`update security_events set severity = 'critical' where id = $1`, [
        event.rows[0].id,
      ]),
    /append-only|permission denied/i
  );
  await assert.rejects(
    () => limited.query(`delete from security_events where id = $1`, [event.rows[0].id]),
    /append-only|permission denied/i
  );
  await limited.end();

  await client.query(`delete from security_events where id = $1`, [event.rows[0].id]);
});
