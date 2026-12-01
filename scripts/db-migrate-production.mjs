/**
 * Production RDS migration runner.
 * Does not load local env files.
 * Does not print PRODUCTION_DATABASE_URL or credentials.
 */
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

import {
  PRODUCTION_MIGRATE_CONFIRMATION,
  PRODUCTION_RDS_INSTANCE,
  PRODUCTION_RDS_REGION,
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

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = "drizzle.config.production.ts";
const IDENTITY_SQL = `
SELECT
  current_database() AS database_name,
  version() AS version,
  current_setting('ssl') AS ssl
`;
const HISTORY_SQL = `
SELECT hash, created_at
FROM drizzle.__drizzle_migrations
ORDER BY created_at DESC
LIMIT 1
`;

function fail(message, extra) {
  const text = extra instanceof Error ? extra.message : extra ? String(extra) : "";
  console.error(redactSecrets([message, text].filter(Boolean).join(" ")));
  process.exit(1);
}

async function promptConfirm() {
  if (!input.isTTY || !output.isTTY) {
    fail(
      "Refusing non-interactive migrate. Run from a terminal and type the confirmation phrase."
    );
  }
  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question(
      `Type ${PRODUCTION_MIGRATE_CONFIRMATION} to apply pending migrations: `
    );
    assertConfirmation(answer);
  } finally {
    rl.close();
  }
}

function sqlHashForTag(tag) {
  const sql = readFileSync(join(root, "drizzle", `${tag}.sql`));
  return createHash("sha256").update(sql).digest("hex");
}

async function main() {
  try {
    assertInteractiveProductionMigrate(process.env);
  } catch (error) {
    fail("Interactive migrate check failed.", error);
  }

  let identity;
  let expectedDatabase;
  try {
    expectedDatabase = requireProductionDatabaseName(
      process.env.PRODUCTION_DATABASE_NAME
    );
    identity = parseProductionDatabaseUrl(process.env.PRODUCTION_DATABASE_URL);
    assertProductionRdsTarget(identity);
    if (identity.database !== expectedDatabase) {
      throw new Error(
        "PRODUCTION_DATABASE_URL database name does not match PRODUCTION_DATABASE_NAME."
      );
    }
  } catch (error) {
    fail("Production URL verification failed.", error);
  }

  console.log("Target (redacted):");
  console.log(`  host: ${identity.host}`);
  console.log(`  port: ${identity.port}`);
  console.log(`  database: ${expectedDatabase}`);
  console.log(`  sslmode: ${identity.sslmode}`);
  console.log(`  region: ${PRODUCTION_RDS_REGION}`);
  console.log(`  rds_instance: ${PRODUCTION_RDS_INSTANCE}`);

  let tls;
  try {
    tls = productionRdsTlsOptions(root);
  } catch (error) {
    fail("RDS CA bundle verification failed.", error);
  }
  const parsed = new URL(process.env.PRODUCTION_DATABASE_URL.trim());
  const client = new pg.Client({
    host: parsed.hostname,
    port: Number(parsed.port || "5432"),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
    ssl: tls,
    connectionTimeoutMillis: 15_000,
  });

  try {
    await client.connect();
  } catch (error) {
    fail("Could not open a verified TLS session to production RDS.", error);
  }

  try {
    const identityResult = await client.query(IDENTITY_SQL);
    const row = identityResult.rows[0];
    try {
      assertLiveDatabaseIdentity({
        currentDatabase: row?.database_name,
        version: row?.version,
        ssl: row?.ssl,
        expectedDatabase,
      });
    } catch (error) {
      fail("Live database identity check failed.", error);
    }

    console.log("Connected engine (redacted):");
    console.log(`  current_database: ${row.database_name}`);
    console.log(`  ssl: ${row.ssl}`);
    console.log(
      `  version: ${String(row.version).split(",")[0] ?? "PostgreSQL"}`
    );

    let history;
    try {
      history = await client.query(HISTORY_SQL);
    } catch (error) {
      fail(
        "Could not read drizzle.__drizzle_migrations. Refusing to migrate an unverified journal.",
        error
      );
    }

    const journal = JSON.parse(
      readFileSync(join(root, "drizzle/meta/_journal.json"), "utf8")
    );
    let pending;
    try {
      const last = history.rows[0] ?? null;
      const lastWhen = last ? Number(last.created_at) : NaN;
      const watermark = journal.entries?.find(
        (entry) => Number(entry.when) === lastWhen
      );
      pending = pendingJournalTags(
        journal.entries,
        last,
        watermark ? sqlHashForTag(watermark.tag) : undefined
      );
    } catch (error) {
      fail("Pending migration preview failed.", error);
    }

    console.log(formatPendingPreview(pending));
    if (pending.length === 0) {
      console.log("No migrations to apply. Exiting without calling drizzle-kit.");
      return;
    }

    await promptConfirm();
  } finally {
    await client.end().catch(() => undefined);
  }

  const args = drizzleKitMigrateArgs(CONFIG_PATH);
  console.log(`Running: npx ${args.join(" ")}`);
  const childEnv = { ...process.env };
  delete childEnv.DATABASE_URL;
  childEnv.PRODUCTION_DATABASE_URL = process.env.PRODUCTION_DATABASE_URL;
  await new Promise((resolve, reject) => {
    const child = spawn("npx", args, {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      env: childEnv,
      shell: process.platform === "win32",
    });
    child.stdout?.on("data", (chunk) => {
      process.stdout.write(redactSecrets(String(chunk)));
    });
    child.stderr?.on("data", (chunk) => {
      process.stderr.write(redactSecrets(String(chunk)));
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`drizzle-kit migrate exited ${code}`));
    });
  }).catch((error) => fail("drizzle-kit migrate failed.", error));
}

main().catch((error) => fail("Production migrate aborted.", error));
