import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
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

test("historical payment-reference duplicates are reported without rewriting rows", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  t.after(async () => {
    await client.end().catch(() => undefined);
  });
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const before = await client.query(
    `select count(*)::int as count from donations where payment_reference is not null`
  );
  const report = await client.query(
    readFileSync("scripts/donation-payment-reference-duplicates.sql", "utf8")
  );
  const after = await client.query(
    `select count(*)::int as count from donations where payment_reference is not null`
  );
  assert.equal(after.rows[0].count, before.rows[0].count);
  console.log(
    JSON.stringify({
      database: "ebenezer_test",
      duplicateGroups: report.rows.length,
      groups: report.rows.map((row) => ({
        canonicalReference: row.canonical_reference,
        duplicateCount: row.duplicate_count,
        statuses: row.verification_statuses,
      })),
    })
  );
});
