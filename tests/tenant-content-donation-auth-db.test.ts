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

const databaseUrl = process.env.DATABASE_URL ?? "";
const databaseName = new URL(databaseUrl || "postgres:///missing").pathname.replace(
  /^\//,
  ""
);

type AuthUser = { uid: string; email: string | undefined } | null;
let currentAuth: AuthUser = null;

mock.module(new URL("../src/lib/email/verify-auth.ts", import.meta.url).href, {
  namedExports: {
    verifyBearerToken: async () => currentAuth,
  },
});

function donationsUrl(churchId: string, organizationId?: string) {
  const params = new URLSearchParams({
    collection: "donations",
    churchId,
    limit: "20",
  });
  if (organizationId) params.set("organizationId", organizationId);
  return `http://localhost/api/tenant-content?${params.toString()}`;
}

function assertNoPrivateDonationFields(body: unknown, donorEmail: string) {
  const serialized = JSON.stringify(body);
  assert.equal(serialized.includes(donorEmail), false);
  assert.equal(serialized.includes("donorEmail"), false);
  assert.equal(serialized.includes("donor_email"), false);
}

test("tenant-content donations require church-review authorization", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const { GET } = await import("../src/app/api/tenant-content/route.ts");

  const stamp = `${Date.now()}`;
  const ids: string[] = [];
  async function user(email: string, platformRole = "user") {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name, platform_role)
       values ($1, $2, 'Tenant', 'Donation', $3) returning id, clerk_id, email`,
      [email, `tenant_donation_${email}`, platformRole]
    );
    ids.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await user(`owner-${stamp}@tenant-donation.test`);
  const orgAdmin = await user(`orgadmin-${stamp}@tenant-donation.test`);
  const editor = await user(`editor-${stamp}@tenant-donation.test`);
  const member = await user(`member-${stamp}@tenant-donation.test`);
  const outsider = await user(`outsider-${stamp}@tenant-donation.test`);
  const superAdmin = await user(`super-${stamp}@tenant-donation.test`, "super_admin");
  const donorEmail = `donor-${stamp}@tenant-donation.test`;

  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Tenant donation ${stamp}`, owner.id]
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
  const churchA = await church(`tenant-don-a-${stamp}`);
  const churchB = await church(`tenant-don-b-${stamp}`);

  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'org_admin', 'active')`,
    [orgId, orgAdmin.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values
      ($1, $2, $3, 'church_admin', 'active'),
      ($1, $2, $4, 'editor', 'active'),
      ($1, $2, $5, 'member', 'active'),
      ($1, $6, $7, 'church_admin', 'active')`,
    [orgId, churchA, owner.id, editor.id, member.id, churchB, outsider.id]
  );

  const campaignA = await client.query(
    `insert into donation_campaigns
      (organization_id, church_id, title, currency, status)
     values ($1, $2, 'Tenant A', 'INR', 'active') returning id`,
    [orgId, churchA]
  );
  const campaignB = await client.query(
    `insert into donation_campaigns
      (organization_id, church_id, title, currency, status)
     values ($1, $2, 'Tenant B', 'INR', 'active') returning id`,
    [orgId, churchB]
  );
  await client.query(
    `insert into donations
      (organization_id, church_id, campaign_id, donor_name, donor_email, amount, currency,
       payment_status, payment_provider, transaction_id, is_anonymous, verification_status)
     values
      ($1, $2, $3, 'Donor A', $4, '125.00', 'INR', 'completed', 'church_direct', $5, false, 'verified'),
      ($1, $6, $7, 'Donor B', $8, '80.00', 'INR', 'completed', 'church_direct', $9, false, 'verified')`,
    [
      orgId,
      churchA,
      campaignA.rows[0].id,
      donorEmail,
      `ref_tenant_a_${stamp}`,
      churchB,
      campaignB.rows[0].id,
      `other-${stamp}@tenant-donation.test`,
      `ref_tenant_b_${stamp}`,
    ]
  );

  t.after(async () => {
    currentAuth = null;
    await client.query(`delete from donations where church_id in ($1, $2)`, [churchA, churchB]);
    await client.query(`delete from donation_campaigns where organization_id = $1`, [orgId]);
    await client.query(`delete from church_memberships where organization_id = $1`, [orgId]);
    await client.query(`delete from organization_memberships where organization_id = $1`, [orgId]);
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

  async function getDonations(churchId: string, organizationId?: string) {
    return GET(new Request(donationsUrl(churchId, organizationId)));
  }

  currentAuth = null;
  const anonymous = await getDonations(churchA, orgId);
  assert.equal(anonymous.status, 401);
  assertNoPrivateDonationFields(await anonymous.json(), donorEmail);

  currentAuth = { uid: member.clerk_id, email: member.email };
  const memberResponse = await getDonations(churchA, orgId);
  assert.equal(memberResponse.status, 403);
  assertNoPrivateDonationFields(await memberResponse.json(), donorEmail);

  currentAuth = { uid: editor.clerk_id, email: editor.email };
  const editorResponse = await getDonations(churchA, orgId);
  assert.equal(editorResponse.status, 403);
  assertNoPrivateDonationFields(await editorResponse.json(), donorEmail);

  currentAuth = { uid: outsider.clerk_id, email: outsider.email };
  const outsiderResponse = await getDonations(churchA, orgId);
  assert.equal(outsiderResponse.status, 403);
  assertNoPrivateDonationFields(await outsiderResponse.json(), donorEmail);

  currentAuth = { uid: owner.clerk_id, email: owner.email };
  const mismatchedOrg = await getDonations(
    churchA,
    "00000000-0000-4000-8000-000000000099"
  );
  assert.equal(mismatchedOrg.status, 403);
  assertNoPrivateDonationFields(await mismatchedOrg.json(), donorEmail);

  async function assertAllowed(userRow: { clerk_id: string; email: string }) {
    currentAuth = { uid: userRow.clerk_id, email: userRow.email };
    const response = await getDonations(churchA, orgId);
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      items?: Array<{ donorEmail?: string; churchId?: string; amount?: number }>;
    };
    assert.equal(Array.isArray(body.items), true);
    assert.equal(body.items?.length, 1);
    assert.equal(body.items?.[0]?.donorEmail, donorEmail);
    assert.equal(body.items?.[0]?.churchId, churchA);
    assert.equal(body.items?.[0]?.amount, 125);
  }

  await assertAllowed(owner);
  await assertAllowed(orgAdmin);
  await assertAllowed(superAdmin);

  currentAuth = { uid: editor.clerk_id, email: editor.email };
  const editorSongs = await GET(
    new Request(
      `http://localhost/api/tenant-content?collection=songs&churchId=${churchA}&organizationId=${orgId}`
    )
  );
  assert.equal(editorSongs.status, 200);
});
