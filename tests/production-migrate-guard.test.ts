import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import {
  PRODUCTION_MIGRATE_CONFIRMATION,
  assertConfirmation,
  assertInteractiveProductionMigrate,
  assertLiveDatabaseIdentity,
  assertProductionRdsTarget,
  drizzleKitMigrateArgs,
  formatPendingPreview,
  parseProductionDatabaseUrl,
  pendingJournalTags,
  productionRdsTlsOptions,
  redactSecrets,
  requireProductionDatabaseName,
} from "../src/db/production-migrate-guard.ts";

const validHost =
  "faithsouls-prod.abcd1234.ap-south-1.rds.amazonaws.com";
const validUrl = `postgresql://appuser:secret@${validHost}:5432/faithsouls?sslmode=require`;

test("parseProductionDatabaseUrl rejects missing and local URLs", () => {
  assert.throws(() => parseProductionDatabaseUrl(undefined), /required/);
  assert.throws(
    () => parseProductionDatabaseUrl("postgresql://postgres@localhost:5432/faithconnecthub"),
    /password/
  );
});

test("assertProductionRdsTarget accepts RDS ap-south-1 faithsouls-prod", () => {
  const identity = parseProductionDatabaseUrl(validUrl);
  assert.equal(identity.host, validHost);
  assert.equal(identity.database, "faithsouls");
  assert.doesNotThrow(() => assertProductionRdsTarget(identity));
});

test("assertProductionRdsTarget rejects localhost, neon, test DBs, and other regions", () => {
  const cases = [
    `postgresql://u:p@localhost:5432/faithsouls?sslmode=require`,
    `postgresql://u:p@127.0.0.1:5432/faithsouls?sslmode=require`,
    `postgresql://u:p@ep-x.ap-south-1.aws.neon.tech:5432/faithsouls?sslmode=require`,
    `postgresql://u:p@faithsouls-prod.abcd.ap-south-1.rds.amazonaws.com:5432/ebenezer_test?sslmode=require`,
    `postgresql://u:p@faithsouls-prod.abcd.ap-south-1.rds.amazonaws.com:5432/faithconnecthub?sslmode=require`,
    `postgresql://u:p@faithsouls-prod.abcd.us-east-1.rds.amazonaws.com:5432/faithsouls?sslmode=require`,
    `postgresql://u:p@other-prod.abcd.ap-south-1.rds.amazonaws.com:5432/faithsouls?sslmode=require`,
    `postgresql://u:p@${validHost}:5432/faithsouls`,
    `postgresql://u:p@faithsouls-prod.extra.label.abcd.ap-south-1.rds.amazonaws.com:5432/faithsouls?sslmode=require`,
    `postgresql://u:p@${validHost}:5432/faithsouls?sslmode=true`,
  ];
  for (const url of cases) {
    assert.throws(() => {
      const identity = parseProductionDatabaseUrl(url);
      assertProductionRdsTarget(identity);
    }, url);
  }
});

test("PRODUCTION_DATABASE_NAME is required", () => {
  assert.throws(() => requireProductionDatabaseName(undefined), /required/);
  assert.throws(() => requireProductionDatabaseName("   "), /required/);
  assert.equal(requireProductionDatabaseName("faithsouls"), "faithsouls");
});

test("assertLiveDatabaseIdentity requires PostgreSQL, ssl on, and exact database name", () => {
  assert.doesNotThrow(() =>
    assertLiveDatabaseIdentity({
      currentDatabase: "faithsouls",
      version: "PostgreSQL 16.4 on x86_64",
      ssl: "on",
      expectedDatabase: "faithsouls",
    })
  );
  assert.throws(
    () =>
      assertLiveDatabaseIdentity({
        currentDatabase: "faithsouls",
        version: "PostgreSQL 16.4",
        ssl: "on",
        expectedDatabase: undefined,
      }),
    /required/
  );
  assert.throws(
    () =>
      assertLiveDatabaseIdentity({
        currentDatabase: "ebenezer_test",
        version: "PostgreSQL 16.4",
        ssl: "on",
        expectedDatabase: "ebenezer_test",
      }),
    /test/
  );
  assert.throws(
    () =>
      assertLiveDatabaseIdentity({
        currentDatabase: "faithsouls",
        version: "MySQL 8",
        ssl: "on",
        expectedDatabase: "faithsouls",
      }),
    /PostgreSQL/
  );
  assert.throws(
    () =>
      assertLiveDatabaseIdentity({
        currentDatabase: "faithsouls",
        version: "PostgreSQL 16.4",
        ssl: "off",
        expectedDatabase: "faithsouls",
      }),
    /SSL/
  );
  assert.throws(
    () =>
      assertLiveDatabaseIdentity({
        currentDatabase: "other",
        version: "PostgreSQL 16.4",
        ssl: "on",
        expectedDatabase: "faithsouls",
      }),
    /does not match PRODUCTION_DATABASE_NAME/
  );
  assert.throws(
    () =>
      assertLiveDatabaseIdentity({
        currentDatabase: "Faithsouls",
        version: "PostgreSQL 16.4",
        ssl: "on",
        expectedDatabase: "faithsouls",
      }),
    /does not match PRODUCTION_DATABASE_NAME/
  );
});

test("pendingJournalTags matches drizzle-orm created_at watermark and refuses empty history", () => {
  const journal = [
    { idx: 35, tag: "0035_email_messages", when: 1789650000000 },
    { idx: 36, tag: "0036_church_custom_domains", when: 1789660000000 },
  ];
  assert.deepEqual(
    pendingJournalTags(journal, { hash: "abc", created_at: 1789650000000 }),
    ["0036_church_custom_domains"]
  );
  assert.deepEqual(
    pendingJournalTags(journal, { hash: "abc", created_at: 1789660000000 }),
    []
  );
  assert.throws(() => pendingJournalTags(journal, null), /empty/);
  assert.throws(
    () =>
      pendingJournalTags(journal, { hash: "abc", created_at: 999 }),
    /exactly one journal timestamp/
  );
  assert.throws(
    () =>
      pendingJournalTags(
        journal,
        { hash: "stored", created_at: 1789650000000 },
        "different-hash"
      ),
    /hash does not match/
  );
  assert.throws(
    () =>
      pendingJournalTags(
        [
          { idx: 1, tag: "a", when: 1 },
          { idx: 2, tag: "b", when: 1 },
        ],
        { hash: "x", created_at: 1 }
      ),
    /duplicate timestamps/
  );
});

test("CI env refuses interactive production migrate", () => {
  assert.throws(
    () => assertInteractiveProductionMigrate({ CI: "true" }),
    /CI/
  );
  assert.doesNotThrow(() => assertInteractiveProductionMigrate({}));
});

test("confirmation phrase is exact and kit args use production config", () => {
  assert.doesNotThrow(() =>
    assertConfirmation(PRODUCTION_MIGRATE_CONFIRMATION)
  );
  assert.throws(() => assertConfirmation("yes"), /Confirmation/);
  assert.deepEqual(drizzleKitMigrateArgs("drizzle.config.production.ts"), [
    "drizzle-kit",
    "migrate",
    "--config",
    "drizzle.config.production.ts",
  ]);
});

test("redactSecrets never leaves a postgres URL in logs", () => {
  const leaked = redactSecrets(
    `failed ${validUrl} password=hunter2 //appuser:secret@host`
  );
  assert.doesNotMatch(leaked, /secret/);
  assert.doesNotMatch(leaked, /hunter2/);
  assert.match(leaked, /\*\*\*/);
});

test("formatPendingPreview lists tags", () => {
  assert.match(
    formatPendingPreview(["0036_church_custom_domains"]),
    /0036_church_custom_domains/
  );
  assert.match(formatPendingPreview([]), /none/);
});

test("production drizzle config never loads env files", () => {
  const source = readFileSync(
    join(import.meta.dirname, "..", "drizzle.config.production.ts"),
    "utf8"
  );
  assert.doesNotMatch(source, /loadEnvFile/);
  assert.match(source, /PRODUCTION_DATABASE_URL/);
  assert.doesNotMatch(source, /process\.env\.DATABASE_URL/);
  assert.match(source, /productionRdsTlsOptions/);
  assert.doesNotMatch(source, /dbCredentials:\s*\{\s*url:/);
});

test("productionRdsTlsOptions loads the repo CA bundle with verified TLS", () => {
  const tls = productionRdsTlsOptions(join(import.meta.dirname, ".."));
  assert.equal(tls.rejectUnauthorized, true);
  assert.match(tls.ca, /BEGIN CERTIFICATE/);
  assert.throws(
    () => productionRdsTlsOptions(join(import.meta.dirname, "missing-ca-root")),
    /rds-ca-bundle/
  );
});

test("production migrate script does not load dotenv files", () => {
  const source = readFileSync(
    join(import.meta.dirname, "..", "scripts/db-migrate-production.mjs"),
    "utf8"
  );
  assert.doesNotMatch(source, /loadEnvFile/);
  assert.match(source, /PRODUCTION_DATABASE_URL/);
  assert.doesNotMatch(source, /process\.env\.DATABASE_URL/);
  assert.match(source, /productionRdsTlsOptions/);
  assert.doesNotMatch(source, /connectionString/);
});
