import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { env } from "@/lib/env";

import {
  connectionConfigHost,
  neonConnectionConfig,
  serverlessPgPoolMax,
} from "./neon-connection";
import * as schema from "./schema";

const POOL_KEY = "rds-ca-bundle-v1";

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
  pgPoolKey?: string;
};

export function getPool(): Pool {
  if (globalForDb.pgPool && globalForDb.pgPoolKey === POOL_KEY) {
    return globalForDb.pgPool;
  }
  if (globalForDb.pgPool) {
    void globalForDb.pgPool.end().catch(() => undefined);
  }

  const connection = neonConnectionConfig(env.DATABASE_URL);
  const vercelMax = serverlessPgPoolMax(connectionConfigHost(connection));
  const pool = new Pool({
    ...connection,
    // Keep serverless pools small. A single client serialized layout + page
    // Promise.all work. Locally allow more concurrency for Next.js compile.
    max: process.env.VERCEL ? vercelMax : 20,
    // A new Neon connection from this network measured 2.3–3.8s.
    // Keep the warm socket across normal gaps between clicks.
    idleTimeoutMillis: process.env.VERCEL ? 20_000 : 300_000,
    // Wait for a free pooled client instead of failing while a sibling
    // request (pricing, dashboard compile) still holds connections.
    connectionTimeoutMillis: 30_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });

  pool.on("error", (error) => {
    console.error("[postgres] Unexpected pool client error", error);
  });

  globalForDb.pgPool = pool;
  globalForDb.pgPoolKey = POOL_KEY;

  return pool;
}

export const db = drizzle(getPool(), { schema });

export type Database = typeof db;
