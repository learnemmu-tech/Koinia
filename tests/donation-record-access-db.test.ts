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

test("donation server actions deny anonymous callers and enforce tenant access", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const { getChurchDonations, getDonationsByEmail } = await import(
    "../src/lib/firebase-donation-queries.ts"
  );
  const {
    DonationRecordAccessError,
    loadChurchDonationsForAdmin,
    loadDonationsForAuthenticatedDonor,
  } = await import("../src/lib/donations/donation-access.ts");

  const stamp = `${Date.now()}`;
  const ids: string[] = [];
  async function user(email: string) {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name)
       values ($1, $2, 'Record', 'Test') returning id, clerk_id, email`,
      [email, `donation_record_${email}`]
    );
    ids.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await user(`owner-${stamp}@donation-record.test`);
  const donor = await user(`donor-${stamp}@donation-record.test`);
  const otherDonor = await user(`other-${stamp}@donation-record.test`);
  const member = await user(`member-${stamp}@donation-record.test`);
  const outsider = await user(`outsider-${stamp}@donation-record.test`);
  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Donation record ${stamp}`, owner.id]
  );
  const orgId = org.rows[0].id as string;
  async function church(slug: string) {
    const row = await client.query(
      `insert into churches (organization_id, name, slug, join_slug)
       values ($1, $2, $3, $3) returning id`,
      [orgId, slug, slug]
    );
    return row.rows[0].id as string;
  }
  const churchA = await church(`record-a-${stamp}`);
  const churchB = await church(`record-b-${stamp}`);
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values
      ($1, $2, $3, 'church_admin', 'active'),
      ($1, $2, $4, 'member', 'active'),
      ($1, $5, $6, 'church_admin', 'active')`,
    [orgId, churchA, owner.id, member.id, churchB, outsider.id]
  );
  const campaignA = await client.query(
    `insert into donation_campaigns
      (organization_id, church_id, title, currency, status)
     values ($1, $2, 'Record A', 'INR', 'active') returning id`,
    [orgId, churchA]
  );
  const campaignB = await client.query(
    `insert into donation_campaigns
      (organization_id, church_id, title, currency, status)
     values ($1, $2, 'Record B', 'INR', 'active') returning id`,
    [orgId, churchB]
  );
  await client.query(
    `insert into donations
      (organization_id, church_id, campaign_id, donor_name, donor_email, amount, currency,
       payment_status, payment_provider, transaction_id, is_anonymous, verification_status)
     values
      ($1, $2, $3, 'Donor A', $4, '100.00', 'INR', 'completed', 'church_direct', $5, false, 'verified'),
      ($1, $6, $7, 'Donor B', $8, '80.00', 'INR', 'completed', 'church_direct', $9, false, 'verified')`,
    [
      orgId,
      churchA,
      campaignA.rows[0].id,
      donor.email,
      `ref_a_${stamp}`,
      churchB,
      campaignB.rows[0].id,
      otherDonor.email,
      `ref_b_${stamp}`,
    ]
  );

  t.after(async () => {
    await client.query(`delete from donations where church_id in ($1, $2)`, [churchA, churchB]);
    await client.query(`delete from donation_campaigns where organization_id = $1`, [orgId]);
    await client.query(`delete from church_memberships where organization_id = $1`, [orgId]);
    await client.query(`delete from churches where organization_id = $1`, [orgId]);
    await client.query(`delete from organizations where id = $1`, [orgId]);
    for (const id of ids) await client.query(`delete from users where id = $1`, [id]);
    await client.end().catch(() => undefined);
    try {
      const { getPool } = await import("../src/db/index.ts");
      await getPool().end().catch(() => undefined);
    } catch {
      // Pool may not have opened.
    }
  });

  await assert.rejects(() => getDonationsByEmail(donor.email), /Sign in to view your donations/);
  await assert.rejects(
    () =>
      getChurchDonations({
        contentMode: "tenant",
        organizationId: orgId,
        churchId: churchA,
      }),
    /Sign in to manage donations/
  );

  const own = await loadDonationsForAuthenticatedDonor(donor.clerk_id);
  assert.equal(own.length, 1);
  assert.equal(own[0]?.donorEmail, donor.email);
  assert.equal(own[0]?.churchId, churchA);

  const otherOwn = await loadDonationsForAuthenticatedDonor(otherDonor.clerk_id);
  assert.equal(otherOwn.length, 1);
  assert.equal(otherOwn[0]?.donorEmail, otherDonor.email);
  assert.equal(
    otherOwn.some((row) => row.donorEmail === donor.email),
    false
  );

  const adminRows = await loadChurchDonationsForAdmin(owner.clerk_id, {
    contentMode: "tenant",
    organizationId: orgId,
    churchId: churchA,
  });
  assert.equal(adminRows.length, 1);
  assert.equal(adminRows[0]?.churchId, churchA);
  assert.equal(adminRows[0]?.donorEmail, donor.email);

  await assert.rejects(
    () =>
      loadChurchDonationsForAdmin(member.clerk_id, {
        contentMode: "tenant",
        organizationId: orgId,
        churchId: churchA,
      }),
    DonationRecordAccessError
  );
  await assert.rejects(
    () =>
      loadChurchDonationsForAdmin(outsider.clerk_id, {
        contentMode: "tenant",
        organizationId: orgId,
        churchId: churchA,
      }),
    DonationRecordAccessError
  );
  await assert.rejects(
    () =>
      loadChurchDonationsForAdmin(owner.clerk_id, {
        contentMode: "tenant",
        organizationId: orgId,
        churchId: churchB,
      }),
    DonationRecordAccessError
  );
});
