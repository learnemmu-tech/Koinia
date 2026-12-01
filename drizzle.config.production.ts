import { defineConfig } from "drizzle-kit";

import {
  assertProductionRdsTarget,
  parseProductionDatabaseUrl,
  productionRdsTlsOptions,
} from "./src/db/production-migrate-guard";

/**
 * Production-only Drizzle Kit config.
 * Does not load dotenv files. Ignores DATABASE_URL.
 * Used only via: drizzle-kit migrate --config drizzle.config.production.ts
 *
 * Discrete credentials so Kit 0.31 applies ssl with certificate verification
 * (URL-only credentials skip Kit's ssl object and can use weaker pg sslmode).
 */
const productionUrl = process.env.PRODUCTION_DATABASE_URL;
const identity = parseProductionDatabaseUrl(productionUrl);
assertProductionRdsTarget(identity);
const parsed = new URL(productionUrl!.trim());

export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    host: parsed.hostname,
    port: Number(parsed.port || "5432"),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
    ssl: productionRdsTlsOptions(process.cwd()),
  },
  strict: true,
  verbose: false,
});
