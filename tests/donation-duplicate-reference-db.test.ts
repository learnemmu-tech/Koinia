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

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({
      userId: null,
      factorVerificationAge: [1, -1],
      sessionClaims: { fva: [1, -1] },
    }),
    verifyToken: async () => ({ sub: null, fva: [1, -1] }),
  },
});

test("duplicate payment references stay church-scoped and uncredited", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const { submitChurchDonation, reviewChurchDonation, churchDonationReport } =
    await import("../src/lib/donations/church-receiving.ts");

  const stamp = `${Date.now()}`;
  const ids: string[] = [];
  const owner = await client.query(
    `insert into users (email, clerk_id, first_name, last_name)
     values ($1, $2, 'Dup', 'Owner') returning id, clerk_id`,
    [`dup-owner-${stamp}@donation-dup.test`, `donation_dup_${stamp}`]
  );
  ids.push(owner.rows[0].id);
  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Donation dup ${stamp}`, owner.rows[0].id]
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
  const churchA = await church(`dup-a-${stamp}`);
  const churchB = await church(`dup-b-${stamp}`);
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [orgId, churchA, owner.rows[0].id]
  );

  async function campaign(churchId: string, title: string) {
    const row = await client.query(
      `insert into donation_campaigns
        (organization_id, church_id, title, description, target_amount, currency, status)
       values ($1, $2, $3, 'Dup', '1000', 'INR', 'active') returning id`,
      [orgId, churchId, title]
    );
    return row.rows[0].id as string;
  }
  const campaignA = await campaign(churchA, `Dup A ${stamp}`);
  const campaignB = await campaign(churchB, `Dup B ${stamp}`);
  await client.query(
    `insert into church_donation_methods
      (church_id, organization_id, method, enabled, display_name, upi_id, ownership_status)
     values
      ($1, $3, 'upi_id', true, 'UPI A', 'church.dupa@okhdfcbank', 'declared'),
      ($2, $3, 'upi_id', true, 'UPI B', 'church.dupb@okhdfcbank', 'declared')`,
    [churchA, churchB, orgId]
  );
  await client.query(
    `insert into church_donation_profiles (church_id, organization_id, authorized_declaration)
     values ($1, $3, true), ($2, $3, true)`,
    [churchA, churchB, orgId]
  );

  t.after(async () => {
    await client.query(`delete from donation_verification_events where church_id in ($1, $2)`, [
      churchA,
      churchB,
    ]);
    await client.query(`delete from donations where church_id in ($1, $2)`, [churchA, churchB]);
    await client.query(`delete from donation_campaigns where organization_id = $1`, [orgId]);
    await client.query(`delete from church_donation_methods where organization_id = $1`, [orgId]);
    await client.query(`delete from church_donation_profiles where organization_id = $1`, [orgId]);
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

  const first = await submitChurchDonation({
    campaignId: campaignA,
    method: "upi_id",
    donorName: "Donor A",
    donorEmail: `a-${stamp}@donation-dup.test`,
    amount: 100,
    isAnonymous: false,
    paymentReference: "UTR DUP 100",
    idempotencyKey: `dup-a-${stamp}`,
  });
  const reused = await submitChurchDonation({
    campaignId: campaignA,
    method: "upi_id",
    donorName: "Donor A",
    donorEmail: `a-${stamp}@donation-dup.test`,
    amount: 100,
    isAnonymous: false,
    paymentReference: "UTR DUP 100",
    idempotencyKey: `dup-a-${stamp}`,
  });
  assert.equal(reused.reused, true);
  assert.equal(reused.id, first.id);

  await assert.rejects(
    () =>
      submitChurchDonation({
        campaignId: campaignA,
        method: "upi_id",
        donorName: "Donor B",
        donorEmail: `b-${stamp}@donation-dup.test`,
        amount: 100,
        isAnonymous: false,
        paymentReference: "utrdup100",
        idempotencyKey: `dup-b-${stamp}`,
      }),
    /already submitted for this church/
  );
  await assert.rejects(
    () =>
      submitChurchDonation({
        campaignId: campaignA,
        method: "upi_id",
        donorName: "Donor Tab",
        donorEmail: `tab-${stamp}@donation-dup.test`,
        amount: 100,
        isAnonymous: false,
        paymentReference: "UTR\tDUP 100",
        idempotencyKey: `dup-tab-${stamp}`,
      }),
    /already submitted for this church/
  );
  await assert.rejects(
    () =>
      submitChurchDonation({
        campaignId: campaignA,
        method: "upi_id",
        donorName: "Donor Space",
        donorEmail: `space-${stamp}@donation-dup.test`,
        amount: 100,
        isAnonymous: false,
        paymentReference: "  utr dup 100  ",
        idempotencyKey: `dup-space-${stamp}`,
      }),
    /already submitted for this church/
  );

  const otherChurch = await submitChurchDonation({
    campaignId: campaignB,
    method: "upi_id",
    donorName: "Donor C",
    donorEmail: `c-${stamp}@donation-dup.test`,
    amount: 100,
    isAnonymous: false,
    paymentReference: "UTR DUP 100",
    idempotencyKey: `dup-c-${stamp}`,
  });
  assert.equal(otherChurch.reused, false);

  const concurrent = await Promise.allSettled([
    submitChurchDonation({
      campaignId: campaignA,
      method: "upi_id",
      donorName: "Donor D",
      donorEmail: `d-${stamp}@donation-dup.test`,
      amount: 125,
      isAnonymous: false,
      paymentReference: "CONCURRENTUTR",
      idempotencyKey: `dup-d1-${stamp}`,
    }),
    submitChurchDonation({
      campaignId: campaignA,
      method: "upi_id",
      donorName: "Donor E",
      donorEmail: `e-${stamp}@donation-dup.test`,
      amount: 125,
      isAnonymous: false,
      paymentReference: "CONCURRENTUTR",
      idempotencyKey: `dup-d2-${stamp}`,
    }),
  ]);
  const fulfilled = concurrent.filter((result) => result.status === "fulfilled");
  const rejected = concurrent.filter((result) => result.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);

  const pending = await client.query(
    `select id, verification_status, payment_status from donations where id = $1`,
    [first.id]
  );
  assert.equal(pending.rows[0].verification_status, "awaiting_verification");
  assert.equal(pending.rows[0].payment_status, "pending");

  const report = await churchDonationReport({
    clerkId: owner.rows[0].clerk_id,
    churchId: churchA,
  });
  assert.equal(
    report.rows.some((row) => row.paymentReference === "UTRDUP100"),
    true
  );
});
