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
let emailShouldFail = false;
let emailSends = 0;

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({ userId: currentClerkId }),
    verifyToken: async () => ({ sub: currentClerkId }),
  },
});

mock.module(new URL("../src/lib/email/send-email.ts", import.meta.url).href, {
  namedExports: {
    sendEmail: async () => {
      emailSends += 1;
      if (emailShouldFail) {
        return { success: false, error: "temporary timeout" };
      }
      return { success: true, id: `msg_${emailSends}`, status: "submitted" };
    },
  },
});

test("security notification outbox is durable, tenant-safe, and retryable", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const table = await client.query(
    `select 1 from information_schema.tables where table_name = 'security_notification_outbox'`
  );
  assert.equal(table.rowCount, 1);

  const { db } = await import("../src/db/index.ts");
  const { recordSecurityEvent } = await import("../src/lib/security/record-event.ts");
  const { enqueueSecurityNotificationsForEventId } = await import(
    "../src/lib/security/notification-outbox.ts"
  );
  const {
    claimSecurityNotificationBatch,
    processSecurityNotificationOutbox,
  } = await import("../src/lib/security/notification-worker.ts");

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const churchIds: string[] = [];
  const eventIds: string[] = [];

  t.after(async () => {
    if (orgIds.length > 0) {
      await client.query(
        `delete from security_notification_outbox where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from notifications where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(
        `delete from security_events where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(
        `delete from church_memberships where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(
        `delete from organization_memberships where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from subscriptions where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from churches where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from organizations where id = any($1::uuid[])`, [orgIds]);
    }
    if (eventIds.length > 0) {
      await client.query(
        `delete from security_notification_outbox where security_event_id = any($1::uuid[])`,
        [eventIds]
      );
      await client.query(`delete from security_events where id = any($1::uuid[])`, [eventIds]);
    }
    if (userIds.length > 0) {
      await client.query(`delete from users where id = any($1::uuid[])`, [userIds]);
    }
    await client.end();
  });

  async function createUser(label: string, platformRole = "user") {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name, platform_role)
       values ($1, $2, 'Out', $3, $4) returning id, clerk_id, email`,
      [`${label}-${stamp}@outbox.test`, `outbox_${label}_${stamp}`, label, platformRole]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const owner = await createUser("owner");
  const churchAdmin = await createUser("churchadmin");
  const outsider = await createUser("outsider");
  const superAdmin = await createUser("super", "super_admin");
  currentClerkId = owner.clerk_id;

  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Outbox Org ${stamp}`, owner.id]
  );
  const organizationId = org.rows[0].id as string;
  orgIds.push(organizationId);
  await client.query(`update users set organization_id = $1 where id = any($2::uuid[])`, [
    organizationId,
    [owner.id, churchAdmin.id],
  ]);
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [organizationId, owner.id]
  );
  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug) values ($1, $2, $3, $4) returning id`,
    [
      organizationId,
      `Outbox Church ${stamp}`,
      `outbox-church-${stamp}`,
      `outbox-join-${stamp}`,
    ]
  );
  const churchId = church.rows[0].id as string;
  churchIds.push(churchId);
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [organizationId, churchId, churchAdmin.id]
  );
  await client.query(
    `insert into subscriptions (organization_id, plan_id, status)
     values ($1, 'starter', 'active')`,
    [organizationId]
  );

  const otherOrgOwner = outsider;
  const otherOrg = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Other Org ${stamp}`, otherOrgOwner.id]
  );
  const otherOrganizationId = otherOrg.rows[0].id as string;
  orgIds.push(otherOrganizationId);

  const donationEvent = await recordSecurityEvent(db, {
    eventType: "donation.verified",
    category: "donation",
    severity: "important",
    outcome: "success",
    actor: { source: "authenticated", clerkId: owner.clerk_id },
    organizationId,
    churchId,
    metadata: { note: "verified" },
  });
  eventIds.push(donationEvent.id);

  const donationOutbox = await client.query(
    `select recipient_user_id, channel, audience, organization_id, church_id
     from security_notification_outbox
     where security_event_id = $1
     order by channel`,
    [donationEvent.id]
  );
  assert.equal(donationOutbox.rowCount, 2);
  assert.equal(
    donationOutbox.rows.every((row) => row.recipient_user_id === churchAdmin.id),
    true
  );
  assert.equal(
    donationOutbox.rows.some((row) => row.recipient_user_id === outsider.id),
    false
  );

  const replay = await enqueueSecurityNotificationsForEventId(donationEvent.id);
  assert.equal(replay, 0);
  const afterReplay = await client.query(
    `select count(*)::int as count from security_notification_outbox where security_event_id = $1`,
    [donationEvent.id]
  );
  assert.equal(afterReplay.rows[0].count, 2);

  const billingEvent = await recordSecurityEvent(db, {
    eventType: "subscription.activated",
    category: "subscription",
    severity: "important",
    outcome: "success",
    actor: { source: "system", systemActor: "system.job" },
    organizationId,
    metadata: { planId: "starter" },
  });
  eventIds.push(billingEvent.id);
  const billingOutbox = await client.query(
    `select recipient_user_id, audience, channel, church_id
     from security_notification_outbox
     where security_event_id = $1`,
    [billingEvent.id]
  );
  assert.equal(
    billingOutbox.rows.some(
      (row) => row.recipient_user_id === owner.id && row.audience === "billing_admin"
    ),
    true
  );
  const churchAdminBilling = billingOutbox.rows.filter(
    (row) => row.recipient_user_id === churchAdmin.id
  );
  assert.equal(churchAdminBilling.length > 0, true);
  assert.equal(
    churchAdminBilling.every((row) => row.audience === "church_admin"),
    true
  );
  assert.equal(
    churchAdminBilling.every((row) => row.church_id === churchId),
    true
  );

  const criticalEvent = await recordSecurityEvent(db, {
    eventType: "subscription.reconciliation.mismatch",
    category: "subscription",
    severity: "critical",
    outcome: "detected",
    actor: { source: "system", systemActor: "system.job" },
    organizationId,
  });
  eventIds.push(criticalEvent.id);
  const superRows = await client.query(
    `select recipient_user_id, audience from security_notification_outbox
     where security_event_id = $1 and audience = 'super_admin'`,
    [criticalEvent.id]
  );
  assert.equal(
    superRows.rows.some((row) => row.recipient_user_id === superAdmin.id),
    true
  );

  emailShouldFail = false;
  emailSends = 0;
  const first = await processSecurityNotificationOutbox({
    workerId: "test-worker-a",
    limit: 50,
  });
  assert.equal(first.delivered > 0, true);
  const deliveredDonation = await client.query(
    `select status, channel from security_notification_outbox where security_event_id = $1`,
    [donationEvent.id]
  );
  assert.equal(
    deliveredDonation.rows.every((row) => row.status === "delivered"),
    true
  );
  const inApp = await client.query(
    `select user_id, title, message from notifications
     where organization_id = $1 and user_id = $2 and type = 'security'`,
    [organizationId, churchAdmin.id]
  );
  assert.equal(inApp.rowCount && inApp.rowCount > 0, true);
  assert.equal(String(inApp.rows[0].message).includes("amount"), false);

  const churchBillingNotice = await client.query(
    `select message, title from notifications
     where organization_id = $1 and user_id = $2 and type = 'security'
     order by created_at desc`,
    [organizationId, churchAdmin.id]
  );
  const billingNoticeText = churchBillingNotice.rows
    .map((row) => `${row.title} ${row.message}`)
    .join(" ")
    .toLowerCase();
  assert.equal(billingNoticeText.includes("razorpay"), false);
  assert.equal(billingNoticeText.includes("receipt"), false);

  const retryEvent = await recordSecurityEvent(db, {
    eventType: "subscription.payment.failed",
    category: "payment",
    severity: "important",
    outcome: "failed",
    actor: { source: "system", systemActor: "webhook.razorpay" },
    organizationId,
  });
  eventIds.push(retryEvent.id);
  emailShouldFail = true;
  const failed = await processSecurityNotificationOutbox({
    workerId: "test-worker-fail",
    limit: 50,
  });
  assert.equal(failed.retried > 0, true);
  const retryRows = await client.query(
    `select channel, status, attempt_count, next_attempt_at
     from security_notification_outbox
     where security_event_id = $1`,
    [retryEvent.id]
  );
  const emailRetry = retryRows.rows.find((row) => row.channel === "email");
  const inAppDelivered = retryRows.rows.find((row) => row.channel === "in_app");
  assert.equal(inAppDelivered?.status, "delivered");
  assert.equal(emailRetry?.status, "retryable_failure");
  assert.equal(emailRetry?.attempt_count, 1);

  await client.query(
    `update security_notification_outbox
     set attempt_count = max_attempts - 1, status = 'retryable_failure', next_attempt_at = now() - interval '1 second'
     where security_event_id = $1 and channel = 'email'`,
    [retryEvent.id]
  );
  const dead = await processSecurityNotificationOutbox({
    workerId: "test-worker-dead",
    limit: 50,
  });
  assert.equal(dead.deadLettered > 0, true);
  assert.equal(dead.deadLetter > 0, true);
  assert.equal(typeof dead.oldestDeadLetterAgeSeconds, "number");
  assert.equal(dead.deadLetterItems.length > 0, true);
  assert.equal(
    dead.deadLetterItems.every(
      (item) =>
        !("email" in item) &&
        !String(item.lastError ?? "").includes("@")
    ),
    true
  );
  const deadRow = await client.query(
    `select status, attempt_count from security_notification_outbox
     where security_event_id = $1 and channel = 'email'`,
    [retryEvent.id]
  );
  assert.equal(deadRow.rows[0].status, "dead_letter");
  const deadAttemptCount = deadRow.rows[0].attempt_count as number;
  const afterDead = await processSecurityNotificationOutbox({
    workerId: "test-worker-dead-again",
    limit: 50,
  });
  const deadRowAgain = await client.query(
    `select status, attempt_count from security_notification_outbox
     where security_event_id = $1 and channel = 'email'`,
    [retryEvent.id]
  );
  assert.equal(deadRowAgain.rows[0].status, "dead_letter");
  assert.equal(deadRowAgain.rows[0].attempt_count, deadAttemptCount);
  assert.equal(afterDead.deadLetter > 0, true);
  const recursive = await client.query(
    `select count(*)::int as count from security_notification_outbox
     where event_type = 'audit.notification.dead_letter'`
  );
  assert.equal(recursive.rows[0].count, 0);

  const crashEvent = await recordSecurityEvent(db, {
    eventType: "donation.rejected",
    category: "donation",
    severity: "important",
    outcome: "success",
    actor: { source: "authenticated", clerkId: owner.clerk_id },
    organizationId,
    churchId,
  });
  eventIds.push(crashEvent.id);
  const claimed = await claimSecurityNotificationBatch({
    workerId: "crash-worker",
    limit: 10,
  });
  assert.equal(claimed.length > 0, true);
  await client.query(
    `update security_notification_outbox
     set claimed_at = now() - interval '10 minutes'
     where security_event_id = $1`,
    [crashEvent.id]
  );
  emailShouldFail = false;
  const recovered = await processSecurityNotificationOutbox({
    workerId: "recovery-worker",
    limit: 20,
  });
  assert.equal(recovered.delivered > 0, true);

  const concurrentEvent = await recordSecurityEvent(db, {
    eventType: "donation.submitted",
    category: "donation",
    severity: "important",
    outcome: "success",
    actor: { source: "anonymous" },
    organizationId,
    churchId,
  });
  eventIds.push(concurrentEvent.id);
  const [claimA, claimB] = await Promise.all([
    claimSecurityNotificationBatch({ workerId: "concurrent-a", limit: 10 }),
    claimSecurityNotificationBatch({ workerId: "concurrent-b", limit: 10 }),
  ]);
  const claimedIds = [...claimA, ...claimB]
    .filter((row) => row.security_event_id === concurrentEvent.id)
    .map((row) => row.id);
  assert.equal(new Set(claimedIds).size, claimedIds.length);

  await client.query(
    `update church_memberships set status = 'removed' where user_id = $1 and church_id = $2`,
    [churchAdmin.id, churchId]
  );
  const removedEvent = await recordSecurityEvent(db, {
    eventType: "donation.verified",
    category: "donation",
    severity: "important",
    outcome: "success",
    actor: { source: "authenticated", clerkId: owner.clerk_id },
    organizationId,
    churchId,
  });
  eventIds.push(removedEvent.id);
  const removedOutbox = await client.query(
    `select count(*)::int as count from security_notification_outbox where security_event_id = $1`,
    [removedEvent.id]
  );
  assert.equal(removedOutbox.rows[0].count, 0);

  const subscription = await client.query(
    `select status from subscriptions where organization_id = $1`,
    [organizationId]
  );
  assert.equal(subscription.rows[0].status, "active");

  const { GET } = await import("../src/app/api/cron/security-notifications/route.ts");
  process.env.CRON_SECRET = "test-cron-secret";
  const denied = await GET(new Request("http://localhost/api/cron/security-notifications"));
  assert.equal(denied.status, 401);
  const authorized = await GET(
    new Request("http://localhost/api/cron/security-notifications", {
      headers: { authorization: "Bearer test-cron-secret" },
    })
  );
  assert.equal(authorized.status, 200);
  const authorizedBody = (await authorized.json()) as {
    deadLetter: number;
    oldestDeadLetterAgeSeconds: number | null;
    deadLetterItems: Array<{ lastError?: string | null }>;
  };
  assert.equal(typeof authorizedBody.deadLetter, "number");
  assert.equal(
    authorizedBody.deadLetterItems.every(
      (item) => !String(item.lastError ?? "").includes("@")
    ),
    true
  );
});

test("owner authorization, church subscription scope, and dead-letter recovery", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const { db } = await import("../src/db/index.ts");
  const { recordSecurityEvent } = await import("../src/lib/security/record-event.ts");
  const { recipientStillAuthorized } = await import(
    "../src/lib/security/notification-recipients.ts"
  );
  const {
    inspectSecurityNotificationDeadLetters,
    processSecurityNotificationOutbox,
  } = await import("../src/lib/security/notification-worker.ts");

  const stamp = `${Date.now()}-scope`;
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const eventIds: string[] = [];

  t.after(async () => {
    if (orgIds.length > 0) {
      await client.query(
        `delete from security_notification_outbox where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from notifications where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(
        `delete from security_events where organization_id = any($1::uuid[])`,
        [orgIds]
      );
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
    if (eventIds.length > 0) {
      await client.query(
        `delete from security_notification_outbox where security_event_id = any($1::uuid[])`,
        [eventIds]
      );
      await client.query(`delete from security_events where id = any($1::uuid[])`, [eventIds]);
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
      `insert into users (email, clerk_id, first_name, last_name, platform_role)
       values ($1, $2, 'Scope', $3, 'user') returning id, clerk_id, email`,
      [`${label}-${stamp}@outbox.test`, `outbox_${label}_${stamp}`, label]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  async function createChurch(organizationId: string, label: string) {
    const row = await client.query(
      `insert into churches (organization_id, name, slug, join_slug)
       values ($1, $2, $3, $4) returning id`,
      [
        organizationId,
        `${label} ${stamp}`,
        `${label}-${stamp}`,
        `${label}-join-${stamp}`,
      ]
    );
    return row.rows[0].id as string;
  }

  const validOwner = await createUser("valid-owner");
  const staleOwner = await createUser("stale-owner");
  const suspendedOwner = await createUser("suspended-owner");
  const invitedOwner = await createUser("invited-owner");
  const removedOwner = await createUser("removed-owner");
  const orgAdmin = await createUser("org-admin");
  const churchAdminA = await createUser("church-a");
  const churchAdminB = await createUser("church-b");
  const otherChurchAdmin = await createUser("other-church");
  currentClerkId = validOwner.clerk_id;

  const singleOrg = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Single Church Org ${stamp}`, validOwner.id]
  );
  const singleOrganizationId = singleOrg.rows[0].id as string;
  orgIds.push(singleOrganizationId);
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [singleOrganizationId, validOwner.id]
  );
  const singleChurchId = await createChurch(singleOrganizationId, "single-church");
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [singleOrganizationId, singleChurchId, churchAdminA.id]
  );

  const multiOrg = await client.query(
    `insert into organizations (name, owner_id, workspace_type) values ($1, $2, 'multi_church_org') returning id`,
    [`Multi Church Org ${stamp}`, staleOwner.id]
  );
  const multiOrganizationId = multiOrg.rows[0].id as string;
  orgIds.push(multiOrganizationId);
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values
       ($1, $2, 'org_admin', 'active'),
       ($1, $3, 'owner', 'suspended'),
       ($1, $4, 'owner', 'invited')`,
    [multiOrganizationId, orgAdmin.id, suspendedOwner.id, invitedOwner.id]
  );
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [multiOrganizationId, removedOwner.id]
  );
  await client.query(
    `delete from organization_memberships where organization_id = $1 and user_id = $2`,
    [multiOrganizationId, removedOwner.id]
  );
  const churchA = await createChurch(multiOrganizationId, "church-a");
  const churchB = await createChurch(multiOrganizationId, "church-b");
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values
       ($1, $2, $3, 'church_admin', 'active'),
       ($1, $4, $5, 'church_admin', 'active')`,
    [multiOrganizationId, churchA, churchAdminA.id, churchB, churchAdminB.id]
  );

  const otherOrg = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Other Impact Org ${stamp}`, otherChurchAdmin.id]
  );
  const otherOrganizationId = otherOrg.rows[0].id as string;
  orgIds.push(otherOrganizationId);
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [otherOrganizationId, otherChurchAdmin.id]
  );
  const otherChurchId = await createChurch(otherOrganizationId, "other-church");
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [otherOrganizationId, otherChurchId, otherChurchAdmin.id]
  );

  const singleChurchEvent = await recordSecurityEvent(db, {
    eventType: "subscription.activated",
    category: "subscription",
    severity: "important",
    outcome: "success",
    actor: { source: "system", systemActor: "system.job" },
    organizationId: singleOrganizationId,
  });
  eventIds.push(singleChurchEvent.id);
  const singleChurchOutbox = await client.query(
    `select recipient_user_id, audience, church_id
     from security_notification_outbox where security_event_id = $1`,
    [singleChurchEvent.id]
  );
  assert.equal(
    singleChurchOutbox.rows.some(
      (row) =>
        row.recipient_user_id === validOwner.id && row.audience === "billing_admin"
    ),
    true
  );
  assert.equal(
    singleChurchOutbox.rows.some(
      (row) =>
        row.recipient_user_id === churchAdminA.id &&
        row.audience === "church_admin" &&
        row.church_id === singleChurchId
    ),
    true
  );

  const missingChurchEvent = await recordSecurityEvent(db, {
    eventType: "subscription.payment.failed",
    category: "payment",
    severity: "important",
    outcome: "failed",
    actor: { source: "system", systemActor: "webhook.razorpay" },
    organizationId: multiOrganizationId,
  });
  eventIds.push(missingChurchEvent.id);
  const missingChurchOutbox = await client.query(
    `select recipient_user_id, audience
     from security_notification_outbox where security_event_id = $1`,
    [missingChurchEvent.id]
  );
  assert.equal(
    missingChurchOutbox.rows.some(
      (row) => row.recipient_user_id === orgAdmin.id && row.audience === "billing_admin"
    ),
    true
  );
  assert.equal(
    missingChurchOutbox.rows.some((row) => row.recipient_user_id === staleOwner.id),
    false
  );
  assert.equal(
    missingChurchOutbox.rows.some((row) => row.recipient_user_id === suspendedOwner.id),
    false
  );
  assert.equal(
    missingChurchOutbox.rows.some((row) => row.recipient_user_id === invitedOwner.id),
    false
  );
  assert.equal(
    missingChurchOutbox.rows.some((row) => row.recipient_user_id === removedOwner.id),
    false
  );
  assert.equal(
    missingChurchOutbox.rows.some(
      (row) =>
        row.recipient_user_id === churchAdminA.id ||
        row.recipient_user_id === churchAdminB.id
    ),
    false
  );

  const scopedChurchEvent = await recordSecurityEvent(db, {
    eventType: "subscription.entitlement.suspended",
    category: "subscription",
    severity: "high",
    outcome: "success",
    actor: { source: "system", systemActor: "system.job" },
    organizationId: multiOrganizationId,
    churchId: churchA,
  });
  eventIds.push(scopedChurchEvent.id);
  const scopedOutbox = await client.query(
    `select recipient_user_id, audience, church_id
     from security_notification_outbox where security_event_id = $1`,
    [scopedChurchEvent.id]
  );
  assert.equal(
    scopedOutbox.rows.some(
      (row) =>
        row.recipient_user_id === churchAdminA.id &&
        row.audience === "church_admin" &&
        row.church_id === churchA
    ),
    true
  );
  assert.equal(
    scopedOutbox.rows.some((row) => row.recipient_user_id === churchAdminB.id),
    false
  );
  assert.equal(
    scopedOutbox.rows.some((row) => row.recipient_user_id === otherChurchAdmin.id),
    false
  );

  const otherOrgEvent = await recordSecurityEvent(db, {
    eventType: "subscription.activated",
    category: "subscription",
    severity: "important",
    outcome: "success",
    actor: { source: "system", systemActor: "system.job" },
    organizationId: otherOrganizationId,
  });
  eventIds.push(otherOrgEvent.id);
  const otherOrgOutbox = await client.query(
    `select recipient_user_id from security_notification_outbox where security_event_id = $1`,
    [otherOrgEvent.id]
  );
  assert.equal(
    otherOrgOutbox.rows.some((row) => row.recipient_user_id === otherChurchAdmin.id),
    true
  );
  assert.equal(
    otherOrgOutbox.rows.some(
      (row) =>
        row.recipient_user_id === churchAdminA.id ||
        row.recipient_user_id === churchAdminB.id
    ),
    false
  );

  assert.equal(
    await recipientStillAuthorized({
      userId: validOwner.id,
      audience: "billing_admin",
      organizationId: singleOrganizationId,
    }),
    true
  );
  assert.equal(
    await recipientStillAuthorized({
      userId: staleOwner.id,
      audience: "billing_admin",
      organizationId: multiOrganizationId,
    }),
    false
  );
  assert.equal(
    await recipientStillAuthorized({
      userId: suspendedOwner.id,
      audience: "billing_admin",
      organizationId: multiOrganizationId,
    }),
    false
  );

  await client.query(
    `update organization_memberships set status = 'suspended'
     where organization_id = $1 and user_id = $2`,
    [singleOrganizationId, validOwner.id]
  );
  const revokedOwnerEvent = await recordSecurityEvent(db, {
    eventType: "subscription.renewed",
    category: "subscription",
    severity: "important",
    outcome: "success",
    actor: { source: "system", systemActor: "system.job" },
    organizationId: singleOrganizationId,
  });
  eventIds.push(revokedOwnerEvent.id);
  const revokedOutbox = await client.query(
    `select count(*)::int as count from security_notification_outbox
     where security_event_id = $1 and recipient_user_id = $2`,
    [revokedOwnerEvent.id, validOwner.id]
  );
  assert.equal(revokedOutbox.rows[0].count, 0);

  await client.query(
    `update organization_memberships set status = 'active'
     where organization_id = $1 and user_id = $2`,
    [singleOrganizationId, validOwner.id]
  );
  const deliveryEvent = await recordSecurityEvent(db, {
    eventType: "subscription.renewed",
    category: "subscription",
    severity: "important",
    outcome: "success",
    actor: { source: "system", systemActor: "system.job" },
    organizationId: singleOrganizationId,
  });
  eventIds.push(deliveryEvent.id);
  await client.query(
    `update organization_memberships set status = 'suspended'
     where organization_id = $1 and user_id = $2`,
    [singleOrganizationId, validOwner.id]
  );
  emailShouldFail = false;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await processSecurityNotificationOutbox({
      workerId: `owner-revalidate-${attempt}`,
      limit: 50,
    });
    const pending = await client.query(
      `select count(*)::int as count from security_notification_outbox
       where security_event_id = $1 and recipient_user_id = $2
         and status in ('pending', 'processing', 'retryable_failure')`,
      [deliveryEvent.id, validOwner.id]
    );
    if (pending.rows[0].count === 0) break;
  }
  const revokedDelivery = await client.query(
    `select status, last_error from security_notification_outbox
     where security_event_id = $1 and recipient_user_id = $2`,
    [deliveryEvent.id, validOwner.id]
  );
  assert.equal(revokedDelivery.rowCount && revokedDelivery.rowCount > 0, true);
  assert.equal(
    revokedDelivery.rows.every(
      (row) => row.status === "dead_letter" && row.last_error === "recipient_unauthorized"
    ),
    true
  );

  const inspection = await inspectSecurityNotificationDeadLetters();
  assert.equal(inspection.count > 0, true);
  assert.equal(typeof inspection.oldestDeadLetterAgeSeconds, "number");
  const recoverable = inspection.items.find(
    (item) => item.eventType === "subscription.renewed"
  );
  assert.ok(recoverable);
  await client.query(
    `update security_notification_outbox
     set status = 'pending',
         next_attempt_at = now() - interval '1 second',
         claimed_at = null,
         claimed_by = null
     where id = $1 and status = 'dead_letter'`,
    [recoverable.id]
  );
  const recoveredRow = await client.query(
    `select status from security_notification_outbox where id = $1`,
    [recoverable.id]
  );
  assert.equal(recoveredRow.rows[0].status, "pending");
});
