import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parse } from "pg-connection-string";

import { normalizeDatabaseUrl } from "./normalize-database-url";

const NEON_HOST =
  /@(?<host>ep-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.neon\.tech)(?=[:/])/i;

export type NeonConnectionConfig = {
  connectionString?: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  ssl?: {
    servername?: string;
    rejectUnauthorized: true;
    ca?: string;
  } | boolean;
};

function neonHostname(connectionString: string): string | null {
  return connectionString.match(NEON_HOST)?.groups?.host ?? null;
}

function databaseHostname(connectionString: string): string | null {
  try {
    return new URL(connectionString).hostname || null;
  } catch {
    return null;
  }
}

/** Production runtime TLS is AWS RDS only. Preview Neon hosts must not load the RDS CA. */
export function isRdsDatabaseHost(host: string | undefined | null): boolean {
  if (!host) return false;
  return host.trim().toLowerCase().endsWith(".rds.amazonaws.com");
}

export function connectionConfigHost(
  config: NeonConnectionConfig
): string | undefined {
  if (config.host) return config.host;
  if (!config.connectionString) return undefined;
  return databaseHostname(config.connectionString) ?? undefined;
}

/** Neon/RDS pooler hosts share backends; node-pg can use a few clients per isolate. */
export function isPooledDatabaseHost(host: string | undefined | null): boolean {
  if (!host) return false;
  const normalized = host.trim().toLowerCase();
  return normalized.includes("-pooler") || normalized.includes(".pooler.");
}

export function serverlessPgPoolMax(host: string | undefined | null): number {
  return isPooledDatabaseHost(host) ? 4 : 2;
}

function readRdsCaBundle(): string {
  const certificatePath = join(process.cwd(), "global-bundle.pem");
  return readFileSync(certificatePath, "utf8");
}

export function neonConnectionConfig(
  connectionString: string
): NeonConnectionConfig {
  const normalized = normalizeDatabaseUrl(connectionString);

  const parsed = parse(normalized);
  const host = parsed.host ?? databaseHostname(normalized);

  // Vercel Production AWS RDS configuration. Preview is also a Vercel
  // deployment, so RDS TLS is applied only when the host is actually RDS.
  if (process.env.VERCEL && isRdsDatabaseHost(host)) {
    if (!parsed.host) {
      throw new Error("Database hostname is missing.");
    }

    const ca = readRdsCaBundle();
    return {
      host: parsed.host,
      port: parsed.port ? Number(parsed.port) : 5432,
      user: parsed.user ?? undefined,
      password: parsed.password ?? undefined,
      database: parsed.database ?? undefined,
      ssl: {
        ca,
        rejectUnauthorized: true,
        servername: parsed.host,
      },
    };
  }

  // Local development and Vercel Preview Neon configuration.
  // node-postgres honours sslmode=verify-full from the normalized URL.
  const hostname = neonHostname(normalized);

  if (!hostname) {
    return { connectionString: normalized };
  }

  return { connectionString: normalized };
}