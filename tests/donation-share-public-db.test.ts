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

test("public campaign sharing and church-direct totals stay inside ebenezer_test", async (t) => {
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

  const { getPublicActiveDonationCampaign } = await import(
    "../src/lib/donations/public-campaign.ts"
  );
  const {
    publicBankPaymentDetails,
    publicCampaignMethods,
    reviewChurchDonation,
    saveChurchReceivingMethod,
    submitChurchDonation,
  } = await import("../src/lib/donations/church-receiving.ts");
  const { getActiveCampaignForChurch } = await import(
    "../src/lib/templates/public-content.ts"
  );

  const stamp = `${Date.now()}`;
  const ids: string[] = [];
  async function user(email: string) {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name)
       values ($1, $2, 'Share', 'Test') returning id, clerk_id, email`,
      [email, `donation_share_${email}`]
    );
    ids.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await user(`owner-${stamp}@donation-share.test`);
  const outsider = await user(`outsider-${stamp}@donation-share.test`);
  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Donation share ${stamp}`, owner.id]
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
  const churchA = await church(`share-a-${stamp}`);
  const churchB = await church(`share-b-${stamp}`);
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [orgId, owner.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active'), ($1, $4, $5, 'church_admin', 'active')`,
    [orgId, churchA, owner.id, churchB, outsider.id]
  );
  await saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId: churchA,
    method: "upi_id",
    enabled: true,
    displayName: "Church UPI",
    upiId: "church.share@okhdfcbank",
  });
  await saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId: churchA,
    method: "upi_qr",
    enabled: true,
    displayName: "Church QR",
  });
  await saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId: churchA,
    method: "bank_transfer",
    enabled: true,
    displayName: "Church bank",
    accountHolderName: "Share Church",
    bankName: "Example Bank",
    accountNumber: "123456789012",
    ifscCode: "HDFC0001234",
  });
  await client.query(
    `insert into church_donation_profiles (church_id, organization_id, authorized_declaration)
     values ($1, $2, true)
     on conflict (church_id) do update set authorized_declaration = true`,
    [churchA, orgId]
  );

  const active = await client.query(
    `insert into donation_campaigns (organization_id, church_id, title, description, currency, status, current_amount, target_amount)
     values ($1, $2, 'Public share campaign', 'Help the church roof', 'INR', 'active', 0, 5000) returning id`,
    [orgId, churchA]
  );
  const inactive = await client.query(
    `insert into donation_campaigns (organization_id, church_id, title, currency, status)
     values ($1, $2, 'Hidden campaign', 'INR', 'inactive') returning id`,
    [orgId, churchA]
  );
  const otherChurch = await client.query(
    `insert into donation_campaigns (organization_id, church_id, title, currency, status)
     values ($1, $2, 'Other church campaign', 'INR', 'active') returning id`,
    [orgId, churchB]
  );
  const campaignId = active.rows[0].id as string;
  const inactiveId = inactive.rows[0].id as string;
  const otherCampaignId = otherChurch.rows[0].id as string;
  await client.query(
    `insert into donation_campaign_methods (campaign_id, method)
     values ($1, 'upi_qr'), ($1, 'bank_transfer')`,
    [campaignId]
  );

  t.after(async () => {
    await client.query(`delete from donation_verification_events where church_id in ($1, $2)`, [
      churchA,
      churchB,
    ]);
    await client.query(`delete from donations where church_id in ($1, $2)`, [churchA, churchB]);
    await client.query(
      `delete from donation_campaign_methods where campaign_id in (
         select id from donation_campaigns where organization_id = $1
       )`,
      [orgId]
    );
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

  const published = await getPublicActiveDonationCampaign(campaignId);
  assert.equal(published?.campaign.id, campaignId);
  assert.equal(published?.campaign.churchId, undefined);
  assert.equal(published?.campaign.organizationId, undefined);
  assert.equal(published?.campaign.branchId, undefined);
  assert.equal(published?.campaign.churchDirect, true);
  assert.equal(published?.church?.name, `share-a-${stamp}`);
  assert.equal(await getPublicActiveDonationCampaign(inactiveId), null);
  assert.equal(
    await getActiveCampaignForChurch(otherCampaignId, churchA, orgId),
    null
  );
  assert.equal(
    (await getActiveCampaignForChurch(campaignId, churchA, orgId))?.id,
    campaignId
  );

  const methods = await publicCampaignMethods(campaignId);
  const bank = methods.methods.find((method) => method.method === "bank_transfer");
  const publicMethodsJson = JSON.stringify(methods);
  assert.equal(publicMethodsJson.includes("123456789012"), false);
  assert.equal(publicMethodsJson.includes("accountNumberCiphertext"), false);
  assert.equal(bank && "accountNumber" in bank ? bank.accountNumber : "", "•••• 9012");
  const paymentDetails = await publicBankPaymentDetails(campaignId);
  assert.equal(paymentDetails?.accountNumber, "123456789012");
  assert.equal(JSON.stringify(paymentDetails).includes("accountNumberCiphertext"), false);
  assert.equal(JSON.stringify(paymentDetails).includes(churchA), false);
  assert.equal("bankRevealToken" in methods, false);
  assert.equal(await publicBankPaymentDetails(otherCampaignId), null);
  assert.equal(
    methods.methods.some((method) => method.method === "upi_qr"),
    false
  );

  const qrGift = await submitChurchDonation({
    campaignId,
    method: "upi_qr",
    donorName: "QR Donor",
    donorEmail: `qr-${stamp}@donation-share.test`,
    amount: 150,
    isAnonymous: false,
    paymentReference: "UPIQR150REF",
    idempotencyKey: `share-qr-${stamp}`,
  });
  const bankGift = await submitChurchDonation({
    campaignId,
    method: "bank_transfer",
    donorName: "Bank Donor",
    donorEmail: `bank-${stamp}@donation-share.test`,
    amount: 200,
    isAnonymous: false,
    paymentReference: "BANKUTR200",
    idempotencyKey: `share-bank-${stamp}`,
  });

  const pending = await client.query(
    `select receiving_method, payment_reference, verification_status, amount
     from donations where id in ($1, $2) order by amount`,
    [qrGift.id, bankGift.id]
  );
  assert.equal(pending.rows[0].receiving_method, "upi_qr");
  assert.equal(pending.rows[0].payment_reference, "UPIQR150REF");
  assert.equal(pending.rows[0].verification_status, "awaiting_verification");
  assert.equal(pending.rows[1].receiving_method, "bank_transfer");
  assert.equal(pending.rows[1].payment_reference, "BANKUTR200");
  assert.equal(pending.rows[1].verification_status, "awaiting_verification");

  const before = await client.query(
    `select current_amount from donation_campaigns where id = $1`,
    [campaignId]
  );
  assert.equal(Number(before.rows[0].current_amount), 0);

  await reviewChurchDonation({
    clerkId: owner.clerk_id,
    churchId: churchA,
    donationId: qrGift.id,
    decision: "verified",
    verifiedAmount: 150,
  });
  const afterQr = await client.query(
    `select current_amount from donation_campaigns where id = $1`,
    [campaignId]
  );
  assert.equal(Number(afterQr.rows[0].current_amount), 150);

  await assert.rejects(
    () =>
      reviewChurchDonation({
        clerkId: outsider.clerk_id,
        churchId: churchA,
        donationId: bankGift.id,
        decision: "verified",
        verifiedAmount: 200,
      }),
    /access/i
  );

  await reviewChurchDonation({
    clerkId: owner.clerk_id,
    churchId: churchA,
    donationId: bankGift.id,
    decision: "verified",
    verifiedAmount: 200,
  });
  const afterBank = await client.query(
    `select current_amount from donation_campaigns where id = $1`,
    [campaignId]
  );
  assert.equal(Number(afterBank.rows[0].current_amount), 350);
});
