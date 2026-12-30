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
let putShouldFail = false;

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({
      userId: currentClerkId,
      factorVerificationAge: [1, -1],
      sessionClaims: { fva: [1, -1] },
    }),
    verifyToken: async () => ({ sub: currentClerkId, fva: [1, -1] }),
  },
});

mock.module(new URL("../src/lib/storage/s3.ts", import.meta.url).href, {
  namedExports: {
    putObjectBytes: async () => {
      if (putShouldFail) throw new Error("s3 put failed");
    },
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

mock.module(new URL("../src/lib/donations/upi-qr.ts", import.meta.url).href, {
  namedExports: {
    decodeUpiQrImage: async () => ({
      upiId: "church@okhdfcbank",
      payeeName: "Test Church",
    }),
  },
});

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]);

test("donation mutations write tenant-scoped security events", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const receiving = await import("../src/lib/donations/church-receiving.ts");
  const { createDonationCampaign, updateDonationCampaign } = await import(
    "../src/lib/postgres/features.ts"
  );
  const { db } = await import("../src/db/index.ts");
  const { recordDonationSecurityEvent } = await import(
    "../src/lib/security/donation-events.ts"
  );

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  t.after(async () => {
    if (orgIds.length > 0) {
      await client.query(`delete from security_events where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(
        `update donations set evidence_stored_object_id = null
         where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from donation_verification_events where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from donations where organization_id = any($1::uuid[])`, [orgIds]);
      await client.query(
        `delete from donation_campaign_methods where campaign_id in (select id from donation_campaigns where organization_id = any($1::uuid[]))`,
        [orgIds]
      );
      await client.query(`delete from donation_campaigns where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(
        `update church_donation_methods set qr_stored_object_id = null where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from church_donation_methods where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from church_donation_profiles where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from stored_objects where organization_id = any($1::uuid[])`, [orgIds]);
      await client.query(`delete from church_memberships where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(
        `delete from organization_memberships where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from subscriptions where organization_id = any($1::uuid[])`, [orgIds]);
      await client.query(`delete from churches where organization_id = any($1::uuid[])`, [orgIds]);
      await client.query(`delete from organizations where id = any($1::uuid[])`, [orgIds]);
    }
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

  async function createUser(label: string) {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name)
       values ($1, $2, 'Don', $3) returning id, clerk_id, email`,
      [`${label}-${stamp}@donation-events.test`, `don_evt_${label}_${stamp}`, label]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await createUser("owner");
  const member = await createUser("member");
  const outsider = await createUser("outsider");

  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Donation events ${stamp}`, owner.id]
  );
  const orgId = org.rows[0].id as string;
  orgIds.push(orgId);
  const otherOrg = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Donation events other ${stamp}`, outsider.id]
  );
  orgIds.push(otherOrg.rows[0].id);
  await client.query(
    `insert into subscriptions (organization_id, plan_id, status, current_period_end)
     values ($1, 'starter', 'active', now() + interval '2 days')`,
    [orgId]
  );
  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgId, `don-evt-${stamp}`, `don-evt-${stamp}`]
  );
  const churchId = church.rows[0].id as string;
  const otherChurch = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [otherOrg.rows[0].id, `don-evt-b-${stamp}`, `don-evt-b-${stamp}`]
  );
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [orgId, owner.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'member', 'active')`,
    [orgId, churchId, member.id]
  );
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [otherOrg.rows[0].id, outsider.id]
  );

  currentClerkId = owner.clerk_id;
  await receiving.saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId,
    method: "bank_transfer",
    enabled: true,
    displayName: "Church bank",
    accountHolderName: "Church Trust",
    bankName: "HDFC",
    accountNumber: "123456789012",
    ifscCode: "HDFC0001234",
    branchName: "Main",
  });
  const bankCreated = await client.query(
    `select event_type, metadata, actor_user_id, church_id, before_hash, after_hash
     from security_events where church_id = $1 and event_type = 'donation.bank_details.created'`,
    [churchId]
  );
  assert.equal(bankCreated.rowCount, 1);
  assert.equal(bankCreated.rows[0].actor_user_id, owner.id);
  assert.equal(JSON.stringify(bankCreated.rows[0].metadata).includes("123456789012"), false);
  assert.equal(bankCreated.rows[0].metadata.accountLast4, "9012");

  await receiving.saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId,
    method: "bank_transfer",
    enabled: true,
    displayName: "Church bank",
    accountHolderName: "Church Trust",
    bankName: "HDFC",
    accountNumber: "123456789099",
    ifscCode: "HDFC0001234",
    branchName: "Main",
  });
  const bankUpdated = await client.query(
    `select metadata, before_hash, after_hash from security_events
     where church_id = $1 and event_type = 'donation.bank_details.updated'`,
    [churchId]
  );
  assert.equal(bankUpdated.rowCount, 1);
  assert.equal(bankUpdated.rows[0].metadata.accountLast4, "9099");
  assert.notEqual(bankUpdated.rows[0].before_hash, bankUpdated.rows[0].after_hash);
  const cipher = await client.query(
    `select account_number_ciphertext from church_donation_methods
     where church_id = $1 and method = 'bank_transfer'`,
    [churchId]
  );
  const storedMeta = await client.query(
    `select metadata::text as metadata from security_events where church_id = $1`,
    [churchId]
  );
  for (const row of storedMeta.rows) {
    assert.equal(row.metadata.includes(cipher.rows[0].account_number_ciphertext), false);
    assert.equal(row.metadata.includes("123456789012"), false);
    assert.equal(row.metadata.includes("123456789099"), false);
  }

  await receiving.saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId,
    method: "upi_id",
    enabled: true,
    displayName: "UPI",
    upiId: "church@okhdfcbank",
  });
  await receiving.saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId,
    method: "upi_id",
    enabled: true,
    displayName: "UPI",
    upiId: "church2@okhdfcbank",
  });
  const upiEvents = await client.query(
    `select event_type, metadata from security_events
     where church_id = $1 and event_type like 'donation.upi.%' order by created_at`,
    [churchId]
  );
  assert.equal(upiEvents.rows[0].event_type, "donation.upi.created");
  assert.equal(upiEvents.rows[1].event_type, "donation.upi.updated");
  assert.equal(JSON.stringify(upiEvents.rows).includes("church@okhdfcbank"), false);

  await receiving.saveChurchDonationDeclaration({
    clerkId: owner.clerk_id,
    churchId,
    accepted: true,
  });
  const granted = await client.query(
    `select event_type from security_events
     where church_id = $1 and event_type in ('donation.receiving.declaration_submitted','donation.receiving.authorization_granted')`,
    [churchId]
  );
  assert.equal(granted.rowCount, 2);

  const firstQr = await receiving.saveChurchQrImage({
    clerkId: owner.clerk_id,
    churchId,
    fileName: "qr.png",
    mimeType: "image/png",
    bytes: PNG,
    confirmDetails: true,
    confirmMismatch: true,
  });
  const qrUploaded = await client.query(
    `select metadata from security_events where church_id = $1 and event_type = 'donation.qr.uploaded'`,
    [churchId]
  );
  assert.equal(qrUploaded.rowCount, 1);
  assert.equal(qrUploaded.rows[0].metadata.objectId, firstQr.storedObjectId);
  assert.equal(qrUploaded.rows[0].metadata.decoded, true);

  const secondQr = await receiving.saveChurchQrImage({
    clerkId: owner.clerk_id,
    churchId,
    fileName: "qr.png",
    mimeType: "image/png",
    bytes: PNG,
    confirmDetails: true,
    confirmMismatch: true,
  });
  assert.notEqual(secondQr.storedObjectId, firstQr.storedObjectId);
  const qrReplaced = await client.query(
    `select id from security_events where church_id = $1 and event_type = 'donation.qr.replaced'`,
    [churchId]
  );
  assert.equal(qrReplaced.rowCount, 1);

  await receiving.removeChurchQr(owner.clerk_id, churchId);
  const qrDeleted = await client.query(
    `select id from security_events where church_id = $1 and event_type = 'donation.qr.deleted'`,
    [churchId]
  );
  assert.equal(qrDeleted.rowCount, 1);

  await receiving.saveChurchQrImage({
    clerkId: owner.clerk_id,
    churchId,
    fileName: "qr.png",
    mimeType: "image/png",
    bytes: PNG,
    confirmDetails: true,
    confirmMismatch: true,
  });
  await receiving.saveChurchDonationDeclaration({
    clerkId: owner.clerk_id,
    churchId,
    accepted: true,
  });

  currentClerkId = owner.clerk_id;
  const campaignId = await createDonationCampaign({
    churchId,
    organizationId: orgId,
    title: `Gifts ${stamp}`,
    description: "Phase 2",
    targetAmount: 5000,
    currency: "INR",
    status: "inactive",
  });
  await updateDonationCampaign(campaignId, { targetAmount: 8000 });
  await receiving.setCampaignReceivingMethods({
    clerkId: owner.clerk_id,
    churchId,
    campaignId,
    methods: ["upi_qr", "upi_id", "bank_transfer"],
  });
  await updateDonationCampaign(campaignId, { status: "active" });
  const campaignEvents = await client.query(
    `select event_type from security_events
     where entity_id = $1 order by created_at`,
    [campaignId]
  );
  const campaignTypes = campaignEvents.rows.map((row) => row.event_type);
  assert.equal(campaignTypes.includes("donation.campaign.created"), true);
  assert.equal(campaignTypes.includes("donation.campaign.updated"), true);
  assert.equal(campaignTypes.includes("donation.campaign.methods_changed"), true);
  assert.equal(campaignTypes.includes("donation.campaign.published"), true);

  currentClerkId = null;
  const submitted = await receiving.submitChurchDonation({
    campaignId,
    method: "upi_id",
    donorName: "Donor",
    donorEmail: `donor-${stamp}@example.test`,
    amount: 100,
    isAnonymous: true,
    paymentReference: `UTR${stamp}AA`,
    idempotencyKey: `idem-${stamp}-aaaa`,
  });
  const submittedEvent = await client.query(
    `select actor_kind, metadata from security_events
     where entity_id = $1 and event_type = 'donation.submitted'`,
    [submitted.id]
  );
  assert.equal(submittedEvent.rows[0].actor_kind, "anonymous");
  assert.equal(JSON.stringify(submittedEvent.rows[0].metadata).includes("example.test"), false);

  currentClerkId = member.clerk_id;
  const memberGift = await receiving.submitChurchDonation({
    campaignId,
    method: "upi_id",
    donorName: "Member",
    donorEmail: member.email,
    amount: 150,
    isAnonymous: false,
    paymentReference: `UTR${stamp}BB`,
    idempotencyKey: `idem-${stamp}-bbbb`,
  });
  const memberEvent = await client.query(
    `select actor_user_id, metadata from security_events
     where entity_id = $1 and event_type = 'donation.submitted'`,
    [memberGift.id]
  );
  assert.equal(memberEvent.rows[0].actor_user_id, member.id);

  await assert.rejects(
    () =>
      receiving.submitChurchDonation({
        campaignId,
        method: "upi_id",
        donorName: "Donor",
        donorEmail: `donor2-${stamp}@example.test`,
        amount: 100,
        isAnonymous: true,
        paymentReference: `UTR${stamp}AA`,
        idempotencyKey: `idem-${stamp}-cccc`,
      }),
    /already submitted/
  );
  const duplicate = await client.query(
    `select id from security_events
     where church_id = $1 and event_type = 'donation.duplicate_reference_detected'`,
    [churchId]
  );
  assert.equal((duplicate.rowCount ?? 0) >= 1, true);

  currentClerkId = owner.clerk_id;
  await receiving.reviewChurchDonation({
    clerkId: owner.clerk_id,
    churchId,
    donationId: submitted.id,
    decision: "verified",
    verifiedAmount: 90,
  });
  const verified = await client.query(
    `select metadata from security_events where entity_id = $1 and event_type = 'donation.verified'`,
    [submitted.id]
  );
  assert.equal(verified.rowCount, 1);
  const corrected = await client.query(
    `select metadata from security_events
     where entity_id = $1 and event_type = 'donation.amount_corrected'`,
    [submitted.id]
  );
  assert.equal(corrected.rows[0].metadata.verifiedAmount, "90.00");

  await receiving.reviewChurchDonation({
    clerkId: owner.clerk_id,
    churchId,
    donationId: memberGift.id,
    decision: "rejected",
    reason: "Reference mismatch",
  });
  const rejected = await client.query(
    `select id from security_events where entity_id = $1 and event_type = 'donation.rejected'`,
    [memberGift.id]
  );
  assert.equal(rejected.rowCount, 1);

  const offline = await receiving.recordOfflineDonation({
    clerkId: owner.clerk_id,
    churchId,
    campaignId,
    amount: 50,
    donatedOn: new Date().toISOString(),
    donorName: "Cash donor",
  });
  const offlineEvent = await client.query(
    `select id from security_events
     where entity_id = $1 and event_type = 'donation.recorded_offline'`,
    [offline.id]
  );
  assert.equal(offlineEvent.rowCount, 1);

  const totals = await client.query(
    `select current_amount from donation_campaigns where id = $1`,
    [campaignId]
  );
  assert.equal(Number(totals.rows[0].current_amount), 140);

  currentClerkId = outsider.clerk_id;
  await assert.rejects(
    () =>
      receiving.saveChurchReceivingMethod({
        clerkId: outsider.clerk_id,
        churchId,
        method: "upi_id",
        enabled: true,
        displayName: "Hijack",
        upiId: "evil@okhdfcbank",
      }),
    /do not have access/
  );
  const denied = await client.query(
    `select actor_user_id, outcome, church_id from security_events
     where event_type = 'donation.receiving.unauthorized' and church_id = $1
     order by created_at desc limit 1`,
    [churchId]
  );
  assert.equal(denied.rows[0].outcome, "denied");
  assert.equal(denied.rows[0].actor_user_id, outsider.id);

  await updateDonationCampaign(campaignId, { status: "inactive" });
  const closed = await client.query(
    `select id from security_events
     where entity_id = $1 and event_type = 'donation.campaign.closed'`,
    [campaignId]
  );
  assert.equal(closed.rowCount, 1);

  currentClerkId = owner.clerk_id;
  await assert.rejects(
    () =>
      db.transaction(async (tx) => {
        await recordDonationSecurityEvent(tx, {
          eventType: "donation.campaign.updated",
          category: "donation",
          severity: "important",
          outcome: "success",
          clerkId: owner.clerk_id,
          organizationId: orgId,
          churchId,
          entityType: "donation_campaign",
          entityId: campaignId,
        });
        throw new Error("force donation rollback");
      }),
    /force donation rollback/
  );

  await receiving.saveChurchReceivingMethod({
    clerkId: owner.clerk_id,
    churchId,
    method: "bank_transfer",
    enabled: false,
    displayName: "Church bank",
  });
  const bankDeleted = await client.query(
    `select id from security_events
     where church_id = $1 and event_type = 'donation.bank_details.deleted'`,
    [churchId]
  );
  assert.equal((bankDeleted.rowCount ?? 0) >= 1, true);

  const revoked = await client.query(
    `select id from security_events
     where church_id = $1 and event_type = 'donation.receiving.authorization_revoked'`,
    [churchId]
  );
  assert.equal((revoked.rowCount ?? 0) >= 1, true);
});
