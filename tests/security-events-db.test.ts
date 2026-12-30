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

let currentUserId: string | null = null;

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({ userId: currentUserId }),
    verifyToken: async () => ({ sub: currentUserId }),
  },
});

test("security events persist with tenant scope, masking and rollback", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const table = await client.query(
    `select 1 from information_schema.tables where table_name = 'security_events'`
  );
  assert.equal(table.rowCount, 1);

  const { db } = await import("../src/db/index.ts");
  const { recordSecurityEvent } = await import("../src/lib/security/record-event.ts");
  const recordSource = readFileSync(
    new URL("../src/lib/security/record-event.ts", import.meta.url),
    "utf8"
  );
  assert.equal(recordSource.includes(".update(securityEvents)"), false);
  assert.equal(recordSource.includes(".delete(securityEvents)"), false);
  assert.equal(recordSource.includes("export async function update"), false);
  assert.equal(recordSource.includes("export async function delete"), false);

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const eventIds: string[] = [];

  t.after(async () => {
    if (eventIds.length > 0) {
      await client.query(`delete from security_events where id = any($1::uuid[])`, [
        eventIds,
      ]);
    }
    if (userIds.length > 0) {
      await client.query(
        `delete from security_events where actor_user_id = any($1::uuid[])`,
        [userIds]
      );
      await client.query(`delete from church_memberships where user_id = any($1::uuid[])`, [
        userIds,
      ]);
      await client.query(
        `delete from organization_memberships where user_id = any($1::uuid[])`,
        [userIds]
      );
      await client.query(
        `delete from churches where organization_id in (select id from organizations where owner_id = any($1::uuid[]))`,
        [userIds]
      );
      await client.query(`delete from organizations where owner_id = any($1::uuid[])`, [
        userIds,
      ]);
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

  const owner = await client.query(
    `insert into users (email, clerk_id, first_name, last_name, platform_role)
     values ($1, $2, 'Sec', 'Owner', 'user') returning id, clerk_id`,
    [`owner-${stamp}@security-events.test`, `sec_owner_${stamp}`]
  );
  userIds.push(owner.rows[0].id);
  const other = await client.query(
    `insert into users (email, clerk_id, first_name, last_name)
     values ($1, $2, 'Sec', 'Other') returning id, clerk_id`,
    [`other-${stamp}@security-events.test`, `sec_other_${stamp}`]
  );
  userIds.push(other.rows[0].id);

  const orgA = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Sec A ${stamp}`, owner.rows[0].id]
  );
  const orgB = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Sec B ${stamp}`, other.rows[0].id]
  );
  const churchA = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgA.rows[0].id, `sec-a-${stamp}`, `sec-a-${stamp}`]
  );
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [orgA.rows[0].id, owner.rows[0].id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [orgA.rows[0].id, churchA.rows[0].id, owner.rows[0].id]
  );

  const auditBefore = await client.query(`select count(*)::int as n from audit_logs`);
  const verificationBefore = await client.query(
    `select count(*)::int as n from donation_verification_events`
  );

  currentUserId = owner.rows[0].clerk_id;
  const recorded = await recordSecurityEvent(db, {
    eventType: "receiving_details.qr.saved",
    category: "receiving_details",
    severity: "important",
    outcome: "success",
    actor: { source: "session" },
    organizationId: orgA.rows[0].id,
    churchId: churchA.rows[0].id,
    entityType: "stored_object",
    entityId: "qr-object",
    metadata: {
      accountNumber: "123456789012",
      upiId: "church@okhdfcbank",
      password: "should-not-store",
    },
    context: {
      correlationId: `sec-${stamp}`,
      ipAddress: "203.0.113.20",
      userAgent: "FaithSoulsTest",
    },
  });
  eventIds.push(recorded.id);

  const stored = await client.query(`select * from security_events where id = $1`, [
    recorded.id,
  ]);
  assert.equal(stored.rowCount, 1);
  assert.equal(stored.rows[0].actor_user_id, owner.rows[0].id);
  assert.equal(stored.rows[0].actor_role, "owner");
  assert.equal(stored.rows[0].organization_id, orgA.rows[0].id);
  assert.equal(stored.rows[0].church_id, churchA.rows[0].id);
  assert.equal(stored.rows[0].correlation_id, `sec-${stamp}`);
  assert.equal(stored.rows[0].metadata.accountNumber, "•••• 9012");
  assert.equal(stored.rows[0].metadata.upiId, "ch***@okhdfcbank");
  assert.equal(stored.rows[0].metadata.password, "[redacted]");
  assert.equal(JSON.stringify(stored.rows[0].metadata).includes("123456789012"), false);

  currentUserId = null;
  const anonymous = await recordSecurityEvent(db, {
    eventType: "authorization.file.denied",
    category: "authorization",
    severity: "high",
    outcome: "denied",
    actor: { source: "anonymous" },
    churchId: churchA.rows[0].id,
    context: { correlationId: `anon-${stamp}` },
  });
  eventIds.push(anonymous.id);
  const anonymousRow = await client.query(
    `select actor_kind, actor_user_id, outcome from security_events where id = $1`,
    [anonymous.id]
  );
  assert.equal(anonymousRow.rows[0].actor_kind, "anonymous");
  assert.equal(anonymousRow.rows[0].actor_user_id, null);
  assert.equal(anonymousRow.rows[0].outcome, "denied");

  const system = await recordSecurityEvent(db, {
    eventType: "webhook.razorpay.signature_invalid",
    category: "webhook",
    severity: "high",
    outcome: "detected",
    actor: { source: "system", systemActor: "webhook.razorpay" },
    webhook: {
      provider: "razorpay",
      eventId: `evt_${stamp}`,
      signatureValid: false,
    },
  });
  assert.equal(system.correlationId.length >= 8, true);
  eventIds.push(system.id);
  const systemRow = await client.query(
    `select actor_kind, system_actor, webhook_signature_valid from security_events where id = $1`,
    [system.id]
  );
  assert.equal(systemRow.rows[0].actor_kind, "system");
  assert.equal(systemRow.rows[0].system_actor, "webhook.razorpay");
  assert.equal(systemRow.rows[0].webhook_signature_valid, false);
  const generated = await client.query(
    `select correlation_id from security_events where id = $1`,
    [system.id]
  );
  assert.equal(generated.rows[0].correlation_id, system.correlationId);

  await assert.rejects(
    () =>
      recordSecurityEvent(db, {
        eventType: "donation.scope.invalid",
        category: "donation",
        severity: "high",
        outcome: "failed",
        actor: { source: "system", systemActor: "system.job" },
        organizationId: orgB.rows[0].id,
        churchId: churchA.rows[0].id,
      }),
    /do not match/
  );

  currentUserId = owner.rows[0].clerk_id;
  await assert.rejects(
    () =>
      db.transaction(async (tx) => {
        const rolled = await recordSecurityEvent(tx, {
          eventType: "donation.recorded.rollback",
          category: "donation",
          severity: "important",
          outcome: "success",
          actor: { source: "session" },
          churchId: churchA.rows[0].id,
          context: { correlationId: `rollback-${stamp}` },
        });
        eventIds.push(rolled.id);
        throw new Error("force rollback");
      }),
    /force rollback/
  );
  const rolledBack = await client.query(
    `select id from security_events where correlation_id = $1`,
    [`rollback-${stamp}`]
  );
  assert.equal(rolledBack.rowCount, 0);

  const auditAfter = await client.query(`select count(*)::int as n from audit_logs`);
  const verificationAfter = await client.query(
    `select count(*)::int as n from donation_verification_events`
  );
  assert.equal(auditAfter.rows[0].n, auditBefore.rows[0].n);
  assert.equal(verificationAfter.rows[0].n, verificationBefore.rows[0].n);
});
