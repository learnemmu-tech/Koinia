import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import pg from "pg";

import { normalizeDatabaseUrl } from "../src/db/normalize-database-url.ts";
import { normalizePaymentReference } from "../src/lib/donations/receiving-validation.ts";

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

const SQL_NORMALIZE = `
  translate(
    regexp_replace(
      $1::text,
      '['
        || chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(32)
        || chr(160) || chr(5760)
        || chr(8192) || chr(8193) || chr(8194) || chr(8195)
        || chr(8196) || chr(8197) || chr(8198) || chr(8199)
        || chr(8200) || chr(8201) || chr(8202)
        || chr(8232) || chr(8233) || chr(8239)
        || chr(8287) || chr(12288) || chr(65279)
      || ']+',
      '',
      'g'
    ),
    'abcdefghijklmnopqrstuvwxyz',
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  )
`;

test("public and administrator donation boundaries stay inside ebenezer_test", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const samples = [
    "  utr 123  ",
    "UTR\t123",
    "utr\n123",
    " UTR123 ",
    "utr123",
  ];
  for (const sample of samples) {
    const sqlValue = await client.query(`select ${SQL_NORMALIZE} as value`, [sample]);
    assert.equal(sqlValue.rows[0].value, normalizePaymentReference(sample), sample);
  }

  const duplicates = await client.query(
    readFileSync("scripts/donation-payment-reference-duplicates.sql", "utf8")
  );
  assert.equal(Array.isArray(duplicates.rows), true);

  const { getDonationCampaignById } = await import(
    "../src/lib/firebase-donation-queries.ts"
  );
  const {
    DonationCampaignAccessError,
    loadDonationCampaignForAdmin,
  } = await import("../src/lib/donations/admin-campaign.ts");
  const { getDonationForSuccessPage } = await import("../src/lib/donation-server.ts");
  const {
    DonationAccessError,
    getChurchDonationSettings,
    publicBankPaymentDetails,
    publicCampaignMethods,
    saveChurchReceivingMethod,
  } = await import("../src/lib/donations/church-receiving.ts");
  const { GET: methodsGet } = await import("../src/app/api/donations/methods/route.ts");
  const { GET: detailsGet } = await import(
    "../src/app/api/donations/payment-details/route.ts"
  );

  const stamp = `${Date.now()}`;
  const ids: string[] = [];
  async function user(email: string, role = "user") {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name, platform_role)
       values ($1, $2, 'Access', 'Test', $3) returning id, clerk_id, email`,
      [email, `donation_access_${email}`, role]
    );
    ids.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await user(`owner-${stamp}@donation-access.test`);
  const member = await user(`member-${stamp}@donation-access.test`);
  const outsider = await user(`outsider-${stamp}@donation-access.test`);
  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Donation access ${stamp}`, owner.id]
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
  const churchA = await church(`access-a-${stamp}`);
  const churchB = await church(`access-b-${stamp}`);
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values
      ($1, $2, $3, 'church_admin', 'active'),
      ($1, $2, $4, 'member', 'active'),
      ($1, $5, $6, 'church_admin', 'active')`,
    [orgId, churchA, owner.id, member.id, churchB, outsider.id]
  );

  await saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId: churchA,
    method: "bank_transfer",
    enabled: true,
    displayName: "Church bank",
    accountHolderName: "Access Church",
    bankName: "Example Bank",
    accountNumber: "123456789012",
    ifscCode: "HDFC0001234",
  });
  await client.query(
    `insert into church_donation_profiles (church_id, organization_id, authorized_declaration)
     values ($1, $2, true)`,
    [churchA, orgId]
  );
  const campaign = await client.query(
    `insert into donation_campaigns
      (organization_id, church_id, title, description, currency, status, current_amount, target_amount)
     values ($1, $2, 'Access campaign', 'Roof', 'INR', 'active', 0, 1000) returning id`,
    [orgId, churchA]
  );
  const campaignId = campaign.rows[0].id as string;
  await client.query(
    `insert into donation_campaign_methods (campaign_id, method) values ($1, 'bank_transfer')`,
    [campaignId]
  );
  const donation = await client.query(
    `insert into donations
      (organization_id, church_id, campaign_id, donor_name, donor_email, amount, currency,
       payment_status, payment_provider, transaction_id, is_anonymous, verification_status)
     values ($1, $2, $3, 'Public Donor', $4, '100.00', 'INR', 'completed', 'church_direct', $5, false, 'verified')
     returning id`,
    [orgId, churchA, campaignId, `donor-${stamp}@donation-access.test`, `ref_${stamp}`]
  );
  const donationId = donation.rows[0].id as string;

  t.after(async () => {
    await client.query(`delete from donations where church_id in ($1, $2)`, [churchA, churchB]);
    await client.query(
      `delete from donation_campaign_methods where campaign_id = $1`,
      [campaignId]
    );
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

  const publicCampaign = await getDonationCampaignById(campaignId);
  assert.equal(publicCampaign?.id, campaignId);
  assert.equal(publicCampaign?.churchId, undefined);
  assert.equal(publicCampaign?.organizationId, undefined);
  assert.equal(publicCampaign?.branchId, undefined);
  assert.equal(JSON.stringify(publicCampaign).includes(churchA), false);
  assert.equal(JSON.stringify(publicCampaign).includes(orgId), false);

  const adminCampaign = await loadDonationCampaignForAdmin(owner.clerk_id, campaignId);
  assert.equal(adminCampaign?.churchId, churchA);
  assert.equal(adminCampaign?.organizationId, orgId);

  await assert.rejects(
    () => loadDonationCampaignForAdmin(member.clerk_id, campaignId),
    DonationCampaignAccessError
  );
  await assert.rejects(
    () => loadDonationCampaignForAdmin(outsider.clerk_id, campaignId),
    DonationCampaignAccessError
  );

  const methods = await publicCampaignMethods(campaignId);
  assert.equal(JSON.stringify(methods).includes("123456789012"), false);
  const details = await publicBankPaymentDetails(campaignId);
  assert.equal(details?.accountNumber, "123456789012");
  assert.equal(JSON.stringify(details).includes(churchA), false);

  const methodsResponse = await methodsGet(
    new Request(`http://localhost/api/donations/methods?campaignId=${campaignId}`)
  );
  assert.equal(methodsResponse.status, 200);
  assert.equal(methodsResponse.headers.get("Cache-Control"), "private, no-store");
  const methodsBody = await methodsResponse.json();
  assert.equal(JSON.stringify(methodsBody).includes("123456789012"), false);

  const detailsResponse = await detailsGet(
    new Request(`http://localhost/api/donations/payment-details?campaignId=${campaignId}`)
  );
  assert.equal(detailsResponse.status, 200);
  assert.equal(detailsResponse.headers.get("Cache-Control"), "private, no-store");
  const detailsBody = (await detailsResponse.json()) as { accountNumber?: string };
  assert.equal(detailsBody.accountNumber, "123456789012");

  const adminSettings = await getChurchDonationSettings(owner.clerk_id, churchA);
  assert.equal(
    adminSettings.methods.some((method) => method.accountNumber === "123456789012"),
    true
  );
  await assert.rejects(
    () => getChurchDonationSettings(member.clerk_id, churchA),
    DonationAccessError
  );
  await assert.rejects(
    () => getChurchDonationSettings(outsider.clerk_id, churchA),
    DonationAccessError
  );

  const success = await getDonationForSuccessPage(donationId);
  assert.equal(success?.campaign.churchId, undefined);
  assert.equal(success?.campaign.organizationId, undefined);
  assert.equal(success?.campaign.branchId, undefined);
  assert.equal(success?.donation.churchId, undefined);
  assert.equal(success?.donation.organizationId, undefined);
  assert.equal(success?.donation.donorEmail, undefined);
  assert.equal(JSON.stringify(success).includes(churchA), false);
  assert.equal(JSON.stringify(success).includes(`donor-${stamp}@donation-access.test`), false);
});
