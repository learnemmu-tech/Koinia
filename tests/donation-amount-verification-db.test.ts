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
const databaseName = new URL(databaseUrl || "postgres:///missing").pathname.replace(/^\//, "");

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

test("intended and actual donation amounts stay distinct through verification", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({ connectionString: normalizeDatabaseUrl(databaseUrl) });
  await client.connect();
  t.after(async () => {
    try {
      const { getPool } = await import("../src/db/index.ts");
      await getPool().end().catch(() => undefined);
    } catch {
      // Pool may not have opened.
    }
  });
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const columns = await client.query(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'donations' and column_name = 'intended_amount'`
  );
  assert.equal(columns.rowCount, 1);

  const { reviewChurchDonation, saveChurchReceivingMethod, submitChurchDonation } =
    await import("../src/lib/donations/church-receiving.ts");

  const stamp = `${Date.now()}`;
  const ids: string[] = [];
  async function user(email: string) {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name)
       values ($1, $2, 'Amount', 'Test') returning id, clerk_id, email`,
      [email, `donation_amount_${email}`]
    );
    ids.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await user(`owner-${stamp}@donation-amount.test`);
  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Donation amount ${stamp}`, owner.id]
  );
  const orgId = org.rows[0].id as string;
  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgId, `amount-${stamp}`, `amount-${stamp}`]
  );
  const churchId = church.rows[0].id as string;
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [orgId, owner.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [orgId, churchId, owner.id]
  );
  await saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId,
    method: "upi_id",
    enabled: true,
    displayName: "Church UPI",
    upiId: "church.amount@okhdfcbank",
  });
  await client.query(
    `insert into church_donation_profiles (church_id, organization_id, authorized_declaration)
     values ($1, $2, true)
     on conflict (church_id) do update set authorized_declaration = true`,
    [churchId, orgId]
  );
  const campaign = await client.query(
    `insert into donation_campaigns (organization_id, church_id, title, currency, status, current_amount, target_amount)
     values ($1, $2, 'Amount campaign', 'INR', 'active', 0, 5000) returning id`,
    [orgId, churchId]
  );
  const campaignId = campaign.rows[0].id as string;
  await client.query(
    `insert into donation_campaign_methods (campaign_id, method) values ($1, 'upi_id')`,
    [campaignId]
  );

  t.after(async () => {
    await client.query(`delete from donation_verification_events where church_id = $1`, [churchId]);
    await client.query(`delete from donations where church_id = $1`, [churchId]);
    await client.query(`delete from donation_campaign_methods where campaign_id = $1`, [campaignId]);
    await client.query(`delete from donation_campaigns where organization_id = $1`, [orgId]);
    await client.query(`delete from church_donation_methods where organization_id = $1`, [orgId]);
    await client.query(`delete from church_donation_profiles where organization_id = $1`, [orgId]);
    await client.query(`delete from church_memberships where organization_id = $1`, [orgId]);
    await client.query(`delete from organization_memberships where organization_id = $1`, [orgId]);
    await client.query(`delete from churches where organization_id = $1`, [orgId]);
    await client.query(`delete from organizations where id = $1`, [orgId]);
    for (const id of ids) await client.query(`delete from users where id = $1`, [id]);
    await client.end().catch(() => undefined);
  });

  async function submit(label: string, intendedAmount: number, amount: number) {
    return submitChurchDonation({
      campaignId,
      method: "upi_id",
      donorName: `${label} Donor`,
      donorEmail: `${label}-${stamp}@donation-amount.test`,
      amount,
      intendedAmount,
      isAnonymous: false,
      paymentReference: `${label.toUpperCase()}UTR${amount}`,
      idempotencyKey: `amount-${label}-${stamp}`,
    });
  }

  async function donationRow(id: string) {
    const row = await client.query(
      `select amount, intended_amount, verification_status, payment_reference
       from donations where id = $1`,
      [id]
    );
    return row.rows[0] as {
      amount: string;
      intended_amount: string;
      verification_status: string;
      payment_reference: string;
    };
  }

  async function campaignTotal() {
    const row = await client.query(
      `select current_amount from donation_campaigns where id = $1`,
      [campaignId]
    );
    return Number(row.rows[0].current_amount);
  }

  const equalGift = await submit("equal", 500, 500);
  const lowerGift = await submit("lower", 500, 400);
  const higherGift = await submit("higher", 500, 600);
  const rejectedGift = await submit("reject", 500, 450);

  assert.equal(Number((await donationRow(equalGift.id)).intended_amount), 500);
  assert.equal(Number((await donationRow(equalGift.id)).amount), 500);
  assert.equal(Number((await donationRow(lowerGift.id)).intended_amount), 500);
  assert.equal(Number((await donationRow(lowerGift.id)).amount), 400);
  assert.equal(Number((await donationRow(higherGift.id)).intended_amount), 500);
  assert.equal(Number((await donationRow(higherGift.id)).amount), 600);
  assert.equal(await campaignTotal(), 0);

  await assert.rejects(
    () =>
      reviewChurchDonation({
        clerkId: owner.clerk_id,
        churchId,
        donationId: equalGift.id,
        decision: "verified",
      }),
    /actual amount received/i
  );
  assert.equal(await campaignTotal(), 0);

  await reviewChurchDonation({
    clerkId: owner.clerk_id,
    churchId,
    donationId: equalGift.id,
    decision: "verified",
    verifiedAmount: 500,
  });
  assert.equal(await campaignTotal(), 500);
  assert.equal((await donationRow(equalGift.id)).verification_status, "verified");
  assert.equal((await donationRow(equalGift.id)).payment_reference, "EQUALUTR500");

  await reviewChurchDonation({
    clerkId: owner.clerk_id,
    churchId,
    donationId: lowerGift.id,
    decision: "verified",
    verifiedAmount: 400,
  });
  assert.equal(await campaignTotal(), 900);
  assert.equal(Number((await donationRow(lowerGift.id)).intended_amount), 500);
  assert.equal(Number((await donationRow(lowerGift.id)).amount), 400);

  await reviewChurchDonation({
    clerkId: owner.clerk_id,
    churchId,
    donationId: higherGift.id,
    decision: "verified",
    verifiedAmount: 600,
  });
  assert.equal(await campaignTotal(), 1500);
  assert.equal(Number((await donationRow(higherGift.id)).intended_amount), 500);
  assert.equal(Number((await donationRow(higherGift.id)).amount), 600);

  await reviewChurchDonation({
    clerkId: owner.clerk_id,
    churchId,
    donationId: rejectedGift.id,
    decision: "rejected",
    reason: "Reference did not match the church account.",
  });
  assert.equal(await campaignTotal(), 1500);
  const rejected = await donationRow(rejectedGift.id);
  assert.equal(rejected.verification_status, "rejected");
  assert.equal(Number(rejected.intended_amount), 500);
  assert.equal(Number(rejected.amount), 450);
  assert.equal(rejected.payment_reference, "REJECTUTR450");
});
