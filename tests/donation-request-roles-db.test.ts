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

let currentClerkId: string | null = null;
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

test("donation request roles and UTR report stay inside ebenezer_test", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({ connectionString: normalizeDatabaseUrl(databaseUrl) });
  await client.connect();
  t.after(async () => {
    try {
      const { getPool } = await import("../src/db/index.ts");
      await getPool().end().catch(() => undefined);
    } catch {
      // Pool may not have been opened if imports failed.
    }
  });
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const {
    canShowMemberDonationRequest,
    submitDonationRequest,
  } = await import("../src/lib/donations/request-service.ts");
  const {
    churchDonationReport,
    reviewChurchDonation,
    submitChurchDonation,
  } = await import("../src/lib/donations/church-receiving.ts");
  const { createDonationCampaign } = await import("../src/lib/postgres/features.ts");
  const { userCanReviewChurchMemberships } = await import("../src/lib/postgres/session.ts");

  const stamp = `${Date.now()}`;
  const ids: string[] = [];
  async function user(email: string, platformRole = "user") {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name, platform_role)
       values ($1, $2, 'Role', 'Test', $3) returning id, clerk_id, email`,
      [email, `donation_role_${email}`, platformRole]
    );
    ids.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await user(`owner-${stamp}@donation-role.test`);
  const orgAdmin = await user(`org-admin-${stamp}@donation-role.test`);
  const churchAdmin = await user(`church-admin-${stamp}@donation-role.test`);
  const member = await user(`member-${stamp}@donation-role.test`);
  const superAdmin = await user(`super-${stamp}@donation-role.test`, "super_admin");
  const inactive = await user(`inactive-${stamp}@donation-role.test`);
  const outsider = await user(`outsider-${stamp}@donation-role.test`);

  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Donation role ${stamp}`, owner.id]
  );
  const orgId = org.rows[0].id as string;
  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgId, `role-a-${stamp}`, `role-a-${stamp}`]
  );
  const churchId = church.rows[0].id as string;
  const otherChurch = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgId, `role-b-${stamp}`, `role-b-${stamp}`]
  );
  const otherChurchId = otherChurch.rows[0].id as string;

  await client.query(
    `insert into subscriptions (organization_id, plan_id, status, current_period_end)
     values ($1, 'starter', 'active', now() + interval '2 days')`,
    [orgId]
  );
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active'), ($1, $3, 'org_admin', 'active')`,
    [orgId, owner.id, orgAdmin.id]
  );
  async function churchRole(userId: string, targetChurchId: string, role: string, status = "active") {
    await client.query(
      `insert into church_memberships (organization_id, church_id, user_id, role, status)
       values ($1, $2, $3, $4, $5)`,
      [orgId, targetChurchId, userId, role, status]
    );
  }
  await churchRole(owner.id, churchId, "member");
  await churchRole(orgAdmin.id, churchId, "member");
  await churchRole(churchAdmin.id, churchId, "church_admin");
  await churchRole(member.id, churchId, "member");
  await churchRole(superAdmin.id, churchId, "member");
  await churchRole(inactive.id, churchId, "member", "suspended");
  await churchRole(outsider.id, otherChurchId, "church_admin");

  for (const person of [owner, orgAdmin, churchAdmin, member, superAdmin, inactive]) {
    await client.query(
      `update users set organization_id = $1, active_church_id = $2 where id = $3`,
      [orgId, churchId, person.id]
    );
  }
  await client.query(
    `update users set organization_id = $1, active_church_id = $2 where id = $3`,
    [orgId, otherChurchId, outsider.id]
  );

  await client.query(
    `insert into church_donation_profiles (church_id, organization_id, authorized_declaration)
     values ($1, $2, true)`,
    [churchId, orgId]
  );
  await client.query(
    `insert into church_donation_methods
      (church_id, organization_id, method, enabled, display_name, upi_id, ownership_status)
     values ($1, $2, 'upi_id', true, 'Church UPI', 'church.role@okhdfcbank', 'declared')`,
    [churchId, orgId]
  );

  const campaign = await client.query(
    `insert into donation_campaigns (organization_id, church_id, title, currency, status)
     values ($1, $2, 'Role campaign', 'INR', 'active') returning id`,
    [orgId, churchId]
  );
  const campaignId = campaign.rows[0].id as string;
  await client.query(
    `insert into donation_campaign_methods (campaign_id, method) values ($1, 'upi_id')`,
    [campaignId]
  );

  t.after(async () => {
    await client.query(
      `delete from donation_request_events where request_id in (
         select id from donation_requests where organization_id = $1
       )`,
      [orgId]
    );
    await client.query(`delete from donation_requests where organization_id = $1`, [orgId]);
    await client.query(`delete from notifications where organization_id = $1`, [orgId]);
    await client.query(`delete from security_events where organization_id = $1`, [orgId]);
    await client.query(`delete from donation_verification_events where church_id = $1`, [churchId]);
    await client.query(`delete from donations where church_id = $1 or church_id = $2`, [
      churchId,
      otherChurchId,
    ]);
    await client.query(`delete from donation_campaign_methods where campaign_id in (
      select id from donation_campaigns where organization_id = $1
    )`, [orgId]);
    await client.query(`delete from donation_campaigns where organization_id = $1`, [orgId]);
    await client.query(`delete from church_donation_methods where organization_id = $1`, [orgId]);
    await client.query(`delete from church_donation_profiles where organization_id = $1`, [orgId]);
    await client.query(`delete from subscriptions where organization_id = $1`, [orgId]);
    await client.query(`delete from church_memberships where organization_id = $1`, [orgId]);
    await client.query(`delete from organization_memberships where organization_id = $1`, [orgId]);
    await client.query(`delete from churches where organization_id = $1`, [orgId]);
    await client.query(`delete from organizations where id = $1`, [orgId]);
    for (const id of ids) await client.query(`delete from users where id = $1`, [id]);
    await client.end().catch(() => undefined);
  });

  assert.equal(await canShowMemberDonationRequest(member.id), true);
  assert.equal(await canShowMemberDonationRequest(churchAdmin.id), false);
  assert.equal(await canShowMemberDonationRequest(orgAdmin.id), false);
  assert.equal(await canShowMemberDonationRequest(owner.id), false);
  assert.equal(await canShowMemberDonationRequest(superAdmin.id), false);
  assert.equal(await canShowMemberDonationRequest(inactive.id), false);

  const requestPayload = {
    title: "Medical help",
    category: "medical_assistance",
    reason: "Need support for a hospital bill after an emergency visit.",
    amount: "1500",
    additionalInformation: "",
    acknowledged: true,
  };

  const memberSubmit = await submitDonationRequest({
    ...requestPayload,
    userId: member.id,
    idempotencyKey: `aaaaaaaaaaaaaaaa${stamp}`,
  });
  assert.equal(memberSubmit.ok, true);

  for (const [label, person] of [
    ["church_admin", churchAdmin],
    ["org_admin", orgAdmin],
    ["owner", owner],
    ["super_admin", superAdmin],
  ] as const) {
    const denied = await submitDonationRequest({
      ...requestPayload,
      userId: person.id,
      idempotencyKey: `bbbbbbbbbbbbbbbb${stamp}${label.length}`,
    });
    assert.equal(denied.ok, false, `${label} should be denied`);
    if (!denied.ok) {
      assert.match(denied.error, /administrators cannot submit/i);
    }
  }

  const inactiveSubmit = await submitDonationRequest({
    ...requestPayload,
    userId: inactive.id,
    idempotencyKey: `cccccccccccccccc${stamp}`,
  });
  assert.equal(inactiveSubmit.ok, false);
  if (!inactiveSubmit.ok) {
    assert.match(inactiveSubmit.error, /membership/i);
  }

  assert.equal(
    await userCanReviewChurchMemberships(churchAdmin.clerk_id, churchAdmin.email, churchId),
    true
  );
  assert.equal(
    await userCanReviewChurchMemberships(member.clerk_id, member.email, churchId),
    false
  );

  let createdCampaignId = "";
  currentClerkId = churchAdmin.clerk_id;
  try {
    createdCampaignId = await createDonationCampaign({
      churchId,
      organizationId: orgId,
      title: `Admin campaign ${stamp}`,
      description: "Created by church admin in role test",
      targetAmount: 1000,
      currency: "INR",
      status: "inactive",
    });
  } catch (error) {
    const cause = error instanceof Error && "cause" in error ? error.cause : error;
    throw new Error(
      `Admin campaign create failed: ${cause instanceof Error ? cause.message : String(cause)}`
    );
  }
  assert.ok(createdCampaignId);

  currentClerkId = member.clerk_id;
  const submitted = await submitChurchDonation({
    campaignId,
    method: "upi_id",
    donorName: "Member Donor",
    donorEmail: member.email,
    amount: 250,
    isAnonymous: false,
    paymentReference: "UTRROLE250",
    idempotencyKey: `donate-${stamp}`,
  });
  assert.ok(submitted.id);

  currentClerkId = churchAdmin.clerk_id;
  const report = await churchDonationReport({
    clerkId: churchAdmin.clerk_id,
    churchId,
  });
  const reported = report.rows.find((row) => row.id === submitted.id);
  assert.equal(reported?.paymentReference, "UTRROLE250");

  currentClerkId = churchAdmin.clerk_id;
  await reviewChurchDonation({
    clerkId: churchAdmin.clerk_id,
    donationId: submitted.id,
    churchId,
    decision: "verified",
    verifiedAmount: 250,
  });
  const verified = await client.query(
    `select verification_status, payment_reference from donations where id = $1`,
    [submitted.id]
  );
  assert.equal(verified.rows[0].verification_status, "verified");
  assert.equal(verified.rows[0].payment_reference, "UTRROLE250");

  await assert.rejects(
    () => {
      currentClerkId = outsider.clerk_id;
      return churchDonationReport({ clerkId: outsider.clerk_id, churchId });
    },
    /access/i
  );
});
