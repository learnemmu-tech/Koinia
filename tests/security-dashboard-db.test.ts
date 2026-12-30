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

let currentClerkId: string | null = null;

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({ userId: currentClerkId }),
    verifyToken: async () => ({ sub: currentClerkId }),
  },
});

test("security dashboards enforce role scope, redaction, and acknowledgement", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");
  const table = await client.query(
    `select 1 from information_schema.tables where table_name = 'security_event_reviews'`
  );
  assert.equal(table.rowCount, 1);

  const { recordSecurityEvent } = await import("../src/lib/security/record-event.ts");
  const { db } = await import("../src/db/index.ts");
  const { requireSecurityDashboardViewer } = await import(
    "../src/lib/security/dashboard-access.ts"
  );
  const {
    acknowledgeSecurityDashboardEvent,
    getSecurityDashboardEvent,
    getSuperAdminSecurityOperations,
    listSecurityDashboardEvents,
  } = await import("../src/lib/security/dashboard-query.ts");

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const eventIds: string[] = [];

  t.after(async () => {
    if (eventIds.length > 0) {
      await client.query(
        `delete from security_event_reviews where security_event_id = any($1::uuid[])`,
        [eventIds]
      );
      await client.query(
        `delete from security_notification_outbox where security_event_id = any($1::uuid[])`,
        [eventIds]
      );
      await client.query(`delete from security_events where id = any($1::uuid[])`, [
        eventIds,
      ]);
    }
    if (orgIds.length > 0) {
      await client.query(
        `delete from church_memberships where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(
        `delete from organization_memberships where organization_id = any($1::uuid[])`,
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
       values ($1, $2, 'Dash', $3, $4) returning id, clerk_id`,
      [`${label}-${stamp}@dash.test`, `dash_${label}_${stamp}`, label, platformRole]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string };
  }

  const superAdmin = await createUser("super", "super_admin");
  const owner = await createUser("owner");
  const orgAdmin = await createUser("orgadmin");
  const churchAdmin = await createUser("churchadmin");
  const otherChurchAdmin = await createUser("otherchurch");
  const inactiveAdmin = await createUser("inactive");
  const staleOwner = await createUser("stale");

  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Dash Org ${stamp}`, owner.id]
  );
  const organizationId = org.rows[0].id as string;
  orgIds.push(organizationId);
  await client.query(
    `update users set organization_id = $1 where id = any($2::uuid[])`,
    [organizationId, [owner.id, orgAdmin.id, churchAdmin.id, inactiveAdmin.id]]
  );
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active'), ($1, $3, 'org_admin', 'active')`,
    [organizationId, owner.id, orgAdmin.id]
  );

  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $4) returning id`,
    [organizationId, `Dash Church ${stamp}`, `dash-church-${stamp}`, `dash-join-${stamp}`]
  );
  const churchId = church.rows[0].id as string;
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active'),
            ($1, $2, $4, 'church_admin', 'suspended')`,
    [organizationId, churchId, churchAdmin.id, inactiveAdmin.id]
  );

  const otherOrg = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Other Dash Org ${stamp}`, staleOwner.id]
  );
  const otherOrganizationId = otherOrg.rows[0].id as string;
  orgIds.push(otherOrganizationId);
  await client.query(`update users set organization_id = $1 where id = $2`, [
    otherOrganizationId,
    otherChurchAdmin.id,
  ]);
  const otherChurch = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $4) returning id`,
    [
      otherOrganizationId,
      `Other Dash Church ${stamp}`,
      `other-dash-church-${stamp}`,
      `other-dash-join-${stamp}`,
    ]
  );
  const otherChurchId = otherChurch.rows[0].id as string;
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [otherOrganizationId, otherChurchId, otherChurchAdmin.id]
  );

  currentClerkId = owner.clerk_id;
  const donationEvent = await recordSecurityEvent(db, {
    eventType: "donation.verified",
    category: "donation",
    severity: "important",
    outcome: "success",
    actor: { source: "authenticated", clerkId: owner.clerk_id },
    organizationId,
    churchId,
    metadata: { donorEmail: "donor@example.test", note: "verified" },
  });
  eventIds.push(donationEvent.id);

  const billingEvent = await recordSecurityEvent(db, {
    eventType: "subscription.activated",
    category: "subscription",
    severity: "important",
    outcome: "success",
    actor: { source: "system", systemActor: "system.job" },
    organizationId,
    metadata: { planId: "starter", amountMinor: 9900, razorpayPaymentId: "pay_test" },
  });
  eventIds.push(billingEvent.id);

  const otherDonation = await recordSecurityEvent(db, {
    eventType: "donation.verified",
    category: "donation",
    severity: "high",
    outcome: "success",
    actor: { source: "system", systemActor: "system.job" },
    organizationId: otherOrganizationId,
    churchId: otherChurchId,
  });
  eventIds.push(otherDonation.id);

  const criticalEvent = await recordSecurityEvent(db, {
    eventType: "subscription.webhook.signature_failed",
    category: "webhook",
    severity: "critical",
    outcome: "failed",
    actor: { source: "anonymous" },
    organizationId,
    metadata: { token: "secret-token" },
  });
  eventIds.push(criticalEvent.id);

  currentClerkId = superAdmin.clerk_id;
  const superViewer = await requireSecurityDashboardViewer("super_admin");
  assert.ok(superViewer);
  const superList = await listSecurityDashboardEvents(superViewer, {
    q: donationEvent.id,
  });
  assert.equal(superList.items.some((item) => item.id === donationEvent.id), true);
  const superOther = await getSecurityDashboardEvent(superViewer, otherDonation.id);
  assert.ok(superOther);
  const operations = await getSuperAdminSecurityOperations();
  assert.equal(typeof operations.count, "number");

  currentClerkId = churchAdmin.clerk_id;
  assert.equal(await requireSecurityDashboardViewer("super_admin"), null);
  assert.equal(await requireSecurityDashboardViewer("billing_admin"), null);
  const churchViewer = await requireSecurityDashboardViewer("church_admin");
  assert.ok(churchViewer);
  const churchList = await listSecurityDashboardEvents(churchViewer, {});
  assert.equal(churchList.items.some((item) => item.id === donationEvent.id), true);
  assert.equal(churchList.items.some((item) => item.id === otherDonation.id), false);
  assert.equal(churchList.items.some((item) => item.id === criticalEvent.id), false);
  const churchBilling = await getSecurityDashboardEvent(churchViewer, billingEvent.id);
  assert.ok(churchBilling);
  assert.equal("amountMinor" in churchBilling.metadata, false);
  assert.equal("razorpayPaymentId" in churchBilling.metadata, false);
  assert.equal(await getSecurityDashboardEvent(churchViewer, otherDonation.id), null);
  const churchCrossFilter = await listSecurityDashboardEvents(churchViewer, {
    churchId: otherChurchId,
  });
  assert.equal(churchCrossFilter.total, 0);

  currentClerkId = otherChurchAdmin.clerk_id;
  const otherViewer = await requireSecurityDashboardViewer("church_admin");
  assert.ok(otherViewer);
  assert.equal(await getSecurityDashboardEvent(otherViewer, donationEvent.id), null);

  currentClerkId = inactiveAdmin.clerk_id;
  assert.equal(await requireSecurityDashboardViewer("church_admin"), null);

  currentClerkId = owner.clerk_id;
  const ownerViewer = await requireSecurityDashboardViewer("billing_admin");
  assert.ok(ownerViewer);
  const ownerList = await listSecurityDashboardEvents(ownerViewer, {});
  assert.equal(ownerList.items.some((item) => item.id === billingEvent.id), true);
  assert.equal(ownerList.items.some((item) => item.id === donationEvent.id), false);
  assert.equal(await getSecurityDashboardEvent(ownerViewer, otherDonation.id), null);

  currentClerkId = orgAdmin.clerk_id;
  const orgAdminViewer = await requireSecurityDashboardViewer("billing_admin");
  assert.ok(orgAdminViewer);

  currentClerkId = staleOwner.clerk_id;
  await client.query(`update users set organization_id = $1 where id = $2`, [
    organizationId,
    staleOwner.id,
  ]);
  assert.equal(await requireSecurityDashboardViewer("billing_admin"), null);

  currentClerkId = churchAdmin.clerk_id;
  const pageOne = await listSecurityDashboardEvents(churchViewer, { page: 1 });
  const ids = pageOne.items.map((item) => item.id);
  const sorted = [...pageOne.items].sort((a, b) => {
    const time = b.createdAt.getTime() - a.createdAt.getTime();
    return time !== 0 ? time : b.id.localeCompare(a.id);
  });
  assert.deepEqual(
    ids,
    sorted.map((item) => item.id)
  );
  const overflow = await listSecurityDashboardEvents(churchViewer, { page: 9999 });
  assert.equal(overflow.page <= overflow.totalPages, true);

  const before = await client.query(
    `select event_type, metadata from security_events where id = $1`,
    [donationEvent.id]
  );
  assert.equal(
    await acknowledgeSecurityDashboardEvent(churchViewer, donationEvent.id),
    true
  );
  assert.equal(
    await acknowledgeSecurityDashboardEvent(churchViewer, otherDonation.id),
    false
  );
  const after = await client.query(
    `select event_type, metadata from security_events where id = $1`,
    [donationEvent.id]
  );
  assert.equal(after.rows[0].event_type, before.rows[0].event_type);
  assert.deepEqual(after.rows[0].metadata, before.rows[0].metadata);
  const reviews = await client.query(
    `select audience, status from security_event_reviews where security_event_id = $1`,
    [donationEvent.id]
  );
  assert.equal(reviews.rowCount, 1);
  assert.equal(reviews.rows[0].audience, "church_admin");

  currentClerkId = superAdmin.clerk_id;
  assert.equal(
    await acknowledgeSecurityDashboardEvent(superViewer, donationEvent.id),
    true
  );
  const afterSuper = await client.query(
    `select count(*)::int as count from security_event_reviews where security_event_id = $1`,
    [donationEvent.id]
  );
  assert.equal(afterSuper.rows[0].count, 2);
  const churchAfterSuper = await getSecurityDashboardEvent(
    churchViewer,
    donationEvent.id
  );
  assert.equal(churchAfterSuper?.acknowledged, true);

  currentClerkId = otherChurchAdmin.clerk_id;
  assert.equal(
    await acknowledgeSecurityDashboardEvent(otherViewer, donationEvent.id),
    false
  );
});
