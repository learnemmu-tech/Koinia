import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mock } from "node:test";
import test from "node:test";
import pg from "pg";

import { normalizeDatabaseUrl } from "../src/db/normalize-database-url.ts";
import type { AuditArchiveStore } from "../src/lib/security/audit-archive-store.ts";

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

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({ userId: null }),
    verifyToken: async () => ({ sub: null }),
  },
});

function memoryStore(options?: { failPuts?: number }): AuditArchiveStore & {
  objects: Map<string, string>;
  puts: number;
} {
  const objects = new Map<string, string>();
  let remainingFails = options?.failPuts ?? 0;
  const store = {
    bucket: "faithsouls-audit-archive-test",
    objects,
    puts: 0,
    async putObject(input: { key: string; body: string }) {
      store.puts += 1;
      if (remainingFails > 0) {
        remainingFails -= 1;
        throw new Error("s3 put failed");
      }
      objects.set(input.key, input.body);
    },
    async getObject(key: string) {
      return objects.get(key) ?? null;
    },
    async headObject(key: string) {
      return objects.has(key);
    },
  };
  return store;
}

test("audit archive export is idempotent, recoverable, and verifiable", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const { recordSecurityEvent } = await import("../src/lib/security/record-event.ts");
  const { db } = await import("../src/db/index.ts");
  const { exportAuditArchive, verifyAuditArchive } = await import(
    "../src/lib/security/audit-archive.ts"
  );
  const { audiencesForSecurityEvent } = await import(
    "../src/lib/security/notification-policy.ts"
  );

  const stamp = `${Date.now()}`;
  const superAdmin = await client.query(
    `insert into users (email, clerk_id, first_name, last_name, platform_role)
     values ($1, $2, 'Archive', 'Admin', 'super_admin') returning id`,
    [`archive-admin-${stamp}@audit.test`, `archive_admin_${stamp}`]
  );
  t.after(async () => {
    await client.query(
      `delete from security_notification_outbox where recipient_user_id = $1`,
      [superAdmin.rows[0].id]
    );
    await client.query(`delete from users where id = $1`, [superAdmin.rows[0].id]);
    await client.query(`delete from audit_archive_batches`);
    await client.query(
      `update audit_archive_cursors
       set last_occurred_at = null, last_record_id = null, last_sequence = 0,
           last_batch_hash = '0000000000000000000000000000000000000000000000000000000000000000'`
    );
    await client.query(
      `delete from security_events where correlation_id like $1`,
      [`archive-${stamp}%`]
    );
    await client.query(
      `delete from security_events where event_type like 'audit.archive.%'`
    );
    await client.end();
    try {
      const { getPool } = await import("../src/db/index.ts");
      await getPool().end().catch(() => undefined);
    } catch {
      // Pool may not have opened.
    }
  });

  await recordSecurityEvent(db, {
    eventType: "audit.archive.probe",
    category: "audit",
    severity: "routine",
    outcome: "success",
    actor: { source: "system", systemActor: "system.job" },
    metadata: { probe: stamp },
    context: { correlationId: `archive-${stamp}-1` },
  });

  const failing = memoryStore({ failPuts: 100 });
  const failed = await exportAuditArchive({ store: failing });
  assert.equal(failed.configured, true);
  assert.ok(failed.failed >= 1);
  const pending = await client.query(
    `select status, sequence from audit_archive_batches where status in ('pending', 'failed')`
  );
  assert.ok(pending.rowCount && pending.rowCount > 0);
  const cursorAfterFail = await client.query(
    `select last_sequence from audit_archive_cursors where source = 'security_events'`
  );
  assert.equal(cursorAfterFail.rows[0].last_sequence, 0);

  const store = memoryStore();
  const recovered = await exportAuditArchive({ store });
  assert.equal(recovered.failed, 0);
  assert.ok(recovered.exported >= 1);
  const exported = await client.query(
    `select batch_key, sequence, records_key, manifest_key, status
     from audit_archive_batches where source = 'security_events' and status = 'exported'
     order by sequence`
  );
  assert.ok(exported.rowCount && exported.rowCount > 0);
  const exportedKeys = exported.rows.map((row) => row.batch_key);
  const again = await exportAuditArchive({ store });
  const exportedAgain = await client.query(
    `select batch_key from audit_archive_batches where source = 'security_events' and status = 'exported'`
  );
  for (const key of exportedKeys) {
    assert.equal(
      exportedAgain.rows.filter((row) => row.batch_key === key).length,
      1
    );
  }
  const unfinished = await client.query(
    `select count(*)::int as n from audit_archive_batches where status in ('pending', 'failed')`
  );
  assert.equal(unfinished.rows[0].n, 0);
  assert.equal(again.failed, 0);

  const verified = await verifyAuditArchive({ store });
  assert.equal(verified.ok, true);

  const target = exported.rows[0];
  store.objects.delete(target.records_key);
  const missing = await verifyAuditArchive({ store });
  assert.equal(missing.ok, false);
  store.objects.set(target.records_key, '{"tampered":true}');
  const altered = await verifyAuditArchive({ store });
  assert.equal(altered.ok, false);

  const integrity = await client.query(
    `select event_type, severity from security_events
     where event_type = 'audit.archive.integrity_failed'
     order by created_at desc limit 1`
  );
  assert.equal(integrity.rowCount, 1);
  assert.equal(integrity.rows[0].severity, "critical");
  assert.deepEqual(
    audiencesForSecurityEvent({
      eventType: "audit.archive.integrity_failed",
      severity: "critical",
    }),
    ["super_admin"]
  );
  const outbox = await client.query(
    `select audience, channel from security_notification_outbox
     where recipient_user_id = $1
       and security_event_id in (
         select id from security_events where event_type = 'audit.archive.integrity_failed'
       )`,
    [superAdmin.rows[0].id]
  );
  assert.ok(outbox.rowCount && outbox.rowCount > 0);
  assert.equal(outbox.rows[0].audience, "super_admin");
});
