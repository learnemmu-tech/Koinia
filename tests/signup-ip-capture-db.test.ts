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
process.env.FAITHSOULS_TRUST_PROXY_HEADERS = "1";
process.env.CLERK_SECRET_KEY = "test-clerk-secret";

const databaseUrl = process.env.DATABASE_URL ?? "";
const databaseName = new URL(databaseUrl || "postgres:///missing").pathname.replace(
  /^\//,
  ""
);

let currentClerkId: string | null = null;

mock.module("next/headers", {
  namedExports: {
    headers: async () => new Headers(),
    cookies: async () => ({
      get: () => undefined,
      getAll: () => [],
    }),
  },
});

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({
      userId: currentClerkId,
      factorVerificationAge: [1, -1],
      sessionClaims: { fva: [1, -1], sub: currentClerkId },
    }),
    verifyToken: async () => ({ sub: currentClerkId, fva: [1, -1] }),
    clerkClient: async () => ({
      users: {
        getUser: async (uid: string) => ({
          id: uid,
          firstName: "Oauth",
          lastName: "User",
          primaryEmailAddress: {
            emailAddress: `${uid}@signup-ip.test`,
            verification: { status: "verified" },
          },
          emailAddresses: [
            {
              emailAddress: `${uid}@signup-ip.test`,
              verification: { status: "verified" },
            },
          ],
        }),
      },
    }),
  },
});

test("OAuth continue, legacy attach, and missing initial IP capture signup IP", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];

  t.after(async () => {
    if (userIds.length > 0) {
      await client.query(`delete from security_events where actor_user_id = any($1::uuid[])`, [
        userIds,
      ]);
      await client.query(`delete from audit_logs where actor_user_id = any($1::uuid[])`, [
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

  const { POST } = await import("../src/app/api/auth/complete-session/route.ts");
  const { captureSignupIp } = await import("../src/lib/audit/signup-ip.ts");
  const { upsertAppUserFromClerk } = await import("../src/lib/postgres/upsert-app-user.ts");

  currentClerkId = `oauth_${stamp}`;
  const oauthResponse = await POST(
    new Request("http://localhost/api/auth/complete-session", {
      method: "POST",
      headers: {
        Authorization: "Bearer oauth-token",
        "content-type": "application/json",
        "x-vercel-forwarded-for": "203.0.113.80",
      },
      body: JSON.stringify({ callbackUrl: "/" }),
    })
  );
  assert.equal(oauthResponse.status, 200);
  const oauthUser = await client.query(
    `select id, signup_ip, signup_ip_captured_at from users where clerk_id = $1`,
    [currentClerkId]
  );
  assert.equal(oauthUser.rowCount, 1);
  userIds.push(oauthUser.rows[0].id);
  assert.equal(oauthUser.rows[0].signup_ip, "203.0.113.80");
  assert.ok(oauthUser.rows[0].signup_ip_captured_at);

  const legacy = await client.query(
    `insert into users (email, clerk_id, first_name, last_name)
     values ($1, null, 'Legacy', 'User') returning id, email`,
    [`legacy-${stamp}@signup-ip.test`]
  );
  userIds.push(legacy.rows[0].id);
  currentClerkId = `legacy_${stamp}`;
  const attached = await upsertAppUserFromClerk({
    clerkId: currentClerkId,
    email: legacy.rows[0].email,
    firstName: "Legacy",
    lastName: "User",
    emailVerified: true,
  });
  assert.equal(attached.created, false);
  assert.equal(attached.id, legacy.rows[0].id);
  await captureSignupIp({
    user: { id: attached.id, clerkId: attached.clerkId },
    created: attached.created,
    request: new Request("https://example.test/api/auth/complete-session", {
      headers: { "x-vercel-forwarded-for": "198.51.100.44" },
    }),
  });
  const legacyCaptured = await client.query(
    `select signup_ip from users where id = $1`,
    [legacy.rows[0].id]
  );
  assert.equal(legacyCaptured.rows[0].signup_ip, "198.51.100.44");

  const missing = await client.query(
    `insert into users (email, clerk_id, first_name, last_name)
     values ($1, $2, 'Missing', 'Ip') returning id, clerk_id`,
    [`missing-${stamp}@signup-ip.test`, `missing_${stamp}`]
  );
  userIds.push(missing.rows[0].id);
  currentClerkId = missing.rows[0].clerk_id;
  await captureSignupIp({
    user: { id: missing.rows[0].id, clerkId: missing.rows[0].clerk_id },
    request: new Request("https://example.test", {
      headers: { "x-vercel-forwarded-for": "not-an-ip" },
    }),
  });
  const firstMissing = await client.query(
    `select signup_ip, signup_ip_captured_at from users where id = $1`,
    [missing.rows[0].id]
  );
  assert.equal(firstMissing.rows[0].signup_ip, null);
  const capturedAt = firstMissing.rows[0].signup_ip_captured_at;
  await captureSignupIp({
    user: { id: missing.rows[0].id, clerkId: missing.rows[0].clerk_id },
    request: new Request("https://example.test", {
      headers: { "x-vercel-forwarded-for": "2001:db8::44" },
    }),
  });
  const filled = await client.query(
    `select signup_ip, signup_ip_captured_at from users where id = $1`,
    [missing.rows[0].id]
  );
  assert.equal(filled.rows[0].signup_ip, "2001:db8::44");
  assert.equal(
    new Date(filled.rows[0].signup_ip_captured_at).toISOString(),
    new Date(capturedAt).toISOString()
  );
});
