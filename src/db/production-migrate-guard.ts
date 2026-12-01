/**
 * Fail-closed checks for production RDS Drizzle migrations.
 * Never log connection strings, passwords, or query parameters.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const PRODUCTION_RDS_REGION = "ap-south-1";
export const PRODUCTION_RDS_INSTANCE = "faithsouls-prod";
export const PRODUCTION_MIGRATE_CONFIRMATION = "MIGRATE PRODUCTION";
export const PRODUCTION_RDS_CA_BUNDLE = "rds-ca-bundle.pem";

const REJECTED_DATABASE_NAMES = new Set([
  "ebenezer_test",
  "faithconnecthub",
  "development",
  "dev",
  "test",
  "localhost",
]);

const REJECTED_HOST_FRAGMENTS = [
  "localhost",
  "127.0.0.1",
  "[::1]",
  "::1",
  "neon.tech",
  "supabase.co",
];

export type JournalEntry = {
  idx: number;
  tag: string;
  when: number;
};

export type AppliedMigrationRow = {
  hash: string;
  created_at: string | number | bigint | null;
};

export type ProductionUrlIdentity = {
  host: string;
  port: string;
  database: string;
  sslmode: string | null;
  protocol: string;
};

export class ProductionMigrateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProductionMigrateError";
  }
}

export function redactSecrets(text: string): string {
  return text
    .replace(/postgresql:\/\/[^\s'"]+/gi, "postgresql://***")
    .replace(/postgres:\/\/[^\s'"]+/gi, "postgres://***")
    .replace(/\/\/([^:/?#\s]+):([^@/?#\s]+)@/g, "//$1:***@")
    .replace(/(password|pwd|secret|token)=[^&\s'"]+/gi, "$1=***");
}

export function parseProductionDatabaseUrl(
  raw: string | undefined
): ProductionUrlIdentity {
  if (!raw?.trim()) {
    throw new ProductionMigrateError(
      "PRODUCTION_DATABASE_URL is required. Do not use DATABASE_URL."
    );
  }
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ProductionMigrateError(
      "PRODUCTION_DATABASE_URL is not a valid URL."
    );
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new ProductionMigrateError(
      "PRODUCTION_DATABASE_URL must use the postgres or postgresql scheme."
    );
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, "")).trim();
  if (!database) {
    throw new ProductionMigrateError(
      "PRODUCTION_DATABASE_URL must include a database name."
    );
  }
  if (!url.username) {
    throw new ProductionMigrateError(
      "PRODUCTION_DATABASE_URL must include a username."
    );
  }
  if (!url.password) {
    throw new ProductionMigrateError(
      "PRODUCTION_DATABASE_URL must include a password."
    );
  }
  const sslmode = (
    url.searchParams.get("sslmode") ?? url.searchParams.get("ssl")
  )?.toLowerCase() ?? null;
  return {
    host: url.hostname.toLowerCase(),
    port: url.port || "5432",
    database,
    sslmode,
    protocol: url.protocol.replace(/:$/, ""),
  };
}

export function assertProductionRdsTarget(identity: ProductionUrlIdentity): void {
  for (const fragment of REJECTED_HOST_FRAGMENTS) {
    if (identity.host.includes(fragment)) {
      throw new ProductionMigrateError(
        `Refusing host that looks like a development or third-party endpoint.`
      );
    }
  }
  if (identity.port !== "5432") {
    throw new ProductionMigrateError(
      "Refusing non-standard PostgreSQL port for production migrate."
    );
  }
  const rdsHost = new RegExp(
    `^${PRODUCTION_RDS_INSTANCE}\\.(cluster-ro-|cluster-|proxy-)?[a-z0-9]+\\.${PRODUCTION_RDS_REGION}\\.rds\\.amazonaws\\.com$`
  );
  if (!rdsHost.test(identity.host)) {
    throw new ProductionMigrateError(
      `Hostname must be AWS RDS instance ${PRODUCTION_RDS_INSTANCE} in ${PRODUCTION_RDS_REGION}.`
    );
  }
  if (REJECTED_DATABASE_NAMES.has(identity.database.toLowerCase())) {
    throw new ProductionMigrateError(
      "Refusing development or test database name."
    );
  }
  const sslOk =
    identity.sslmode === "require" ||
    identity.sslmode === "verify-ca" ||
    identity.sslmode === "verify-full";
  if (!sslOk) {
    throw new ProductionMigrateError(
      "PRODUCTION_DATABASE_URL must set sslmode to require, verify-ca, or verify-full."
    );
  }
}

export function requireProductionDatabaseName(
  raw: string | undefined
): string {
  const name = raw?.trim() ?? "";
  if (!name) {
    throw new ProductionMigrateError(
      "PRODUCTION_DATABASE_NAME is required and must not be empty."
    );
  }
  if (REJECTED_DATABASE_NAMES.has(name.toLowerCase())) {
    throw new ProductionMigrateError(
      "PRODUCTION_DATABASE_NAME is a development or test database name."
    );
  }
  return name;
}

export function assertLiveDatabaseIdentity(input: {
  currentDatabase: string | null | undefined;
  version: string | null | undefined;
  ssl: string | null | undefined;
  expectedDatabase: string | undefined;
}): void {
  const expected = requireProductionDatabaseName(input.expectedDatabase);
  const current = input.currentDatabase ?? "";
  if (!current) {
    throw new ProductionMigrateError(
      "Could not read current_database(); refusing to migrate."
    );
  }
  if (REJECTED_DATABASE_NAMES.has(current.toLowerCase())) {
    throw new ProductionMigrateError(
      "Connected database name is a development or test database."
    );
  }
  if (current !== expected) {
    throw new ProductionMigrateError(
      "Connected database name does not match PRODUCTION_DATABASE_NAME."
    );
  }
  const version = input.version ?? "";
  if (!/postgresql/i.test(version)) {
    throw new ProductionMigrateError(
      "Connected engine is not PostgreSQL; refusing to migrate."
    );
  }
  const ssl = (input.ssl ?? "").toLowerCase();
  if (ssl !== "on") {
    throw new ProductionMigrateError(
      "SSL is not on for this session; refusing to migrate."
    );
  }
}

/**
 * Drizzle Kit 0.31 / drizzle-orm pg migrator applies every journal file whose
 * `when` is strictly greater than the latest `__drizzle_migrations.created_at`.
 * Hashes are stored but not used to decide pending files.
 */
export function pendingJournalTags(
  journal: JournalEntry[],
  lastApplied: AppliedMigrationRow | null,
  lastAppliedSqlHash?: string
): string[] {
  if (!Array.isArray(journal) || journal.length === 0) {
    throw new ProductionMigrateError("Migration journal is missing or empty.");
  }
  const seenWhen = new Set<number>();
  for (const entry of journal) {
    const when = Number(entry.when);
    if (!Number.isFinite(when) || !entry.tag) {
      throw new ProductionMigrateError("Migration journal entry is corrupted.");
    }
    if (seenWhen.has(when)) {
      throw new ProductionMigrateError(
        "Journal has duplicate timestamps; refusing to guess pending migrations."
      );
    }
    seenWhen.add(when);
  }
  if (!lastApplied || lastApplied.created_at == null) {
    throw new ProductionMigrateError(
      "Drizzle migration history is missing or empty. Refusing to apply the full journal to an unverified database."
    );
  }
  const lastWhen = Number(lastApplied.created_at);
  if (!Number.isFinite(lastWhen)) {
    throw new ProductionMigrateError(
      "Could not parse last applied migration timestamp."
    );
  }
  const watermark = journal.filter((entry) => Number(entry.when) === lastWhen);
  if (watermark.length !== 1) {
    throw new ProductionMigrateError(
      "Last applied created_at does not match exactly one journal timestamp."
    );
  }
  if (
    lastAppliedSqlHash &&
    lastApplied.hash &&
    lastApplied.hash !== lastAppliedSqlHash
  ) {
    throw new ProductionMigrateError(
      "Last applied migration hash does not match this repository SQL file."
    );
  }
  return journal
    .filter((entry) => Number(entry.when) > lastWhen)
    .map((entry) => entry.tag);
}

export function formatPendingPreview(tags: string[]): string {
  if (tags.length === 0) {
    return "Pending Drizzle migrations: none (database is up to date).";
  }
  return [
    "Pending Drizzle migrations:",
    ...tags.map((tag) => `  - ${tag}`),
  ].join("\n");
}

export function assertConfirmation(input: string): void {
  if (input.trim() !== PRODUCTION_MIGRATE_CONFIRMATION) {
    throw new ProductionMigrateError(
      `Confirmation did not match "${PRODUCTION_MIGRATE_CONFIRMATION}". Aborting.`
    );
  }
}

export function drizzleKitMigrateArgs(configPath: string): string[] {
  return ["drizzle-kit", "migrate", "--config", configPath];
}

export function assertInteractiveProductionMigrate(env: NodeJS.ProcessEnv): void {
  if (env.CI) {
    throw new ProductionMigrateError(
      "Refusing to migrate while CI is set. Production migrate is interactive-only."
    );
  }
}

export function productionRdsTlsOptions(rootDir: string): {
  rejectUnauthorized: true;
  ca: string;
} {
  const bundlePath = join(rootDir, PRODUCTION_RDS_CA_BUNDLE);
  if (!existsSync(bundlePath)) {
    throw new ProductionMigrateError(
      "AWS RDS CA bundle rds-ca-bundle.pem is missing. Refusing to migrate."
    );
  }
  const ca = readFileSync(bundlePath, "utf8");
  if (!ca.includes("BEGIN CERTIFICATE")) {
    throw new ProductionMigrateError(
      "AWS RDS CA bundle is empty or invalid. Refusing to migrate."
    );
  }
  return { rejectUnauthorized: true, ca };
}
