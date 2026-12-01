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

export function neonConnectionConfig(
  connectionString: string
): NeonConnectionConfig {
  const normalized = normalizeDatabaseUrl(connectionString);

  // Production AWS RDS configuration.
  if (process.env.VERCEL) {
    const ca = process.env.RDS_CA_CERT;

    if (!ca) {
      throw new Error("RDS_CA_CERT is missing in production.");
    }

    const parsed = parse(normalized);

    if (!parsed.host) {
      throw new Error("Database hostname is missing.");
    }

    return {
      host: parsed.host,
      port: parsed.port ? Number(parsed.port) : 5432,
      user: parsed.user ?? undefined,
      password: parsed.password ?? undefined,
      database: parsed.database ?? undefined,
      ssl: {
        ca,
        servername: parsed.host,
        rejectUnauthorized: true,
      },
    };
  }

  // Local development configuration.
  const hostname = neonHostname(normalized);

  if (!hostname) {
    return { connectionString: normalized };
  }

  return { connectionString: normalized };
}