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

const databaseUrl = process.env.DATABASE_URL ?? "";
const databaseName = new URL(databaseUrl || "postgres:///missing").pathname.replace(
  /^\//,
  ""
);

let currentClerkId: string | null = null;
let factorVerificationAge: [number, number] | null = [1, -1];
let cookieUid: string | null = null;
let cookieFva: [number, number] | null = [1, 1];

mock.module("next/headers", {
  namedExports: {
    headers: async () => new Headers(),
    cookies: async () => ({
      get: (name: string) =>
        name === "__session" && cookieUid ? { value: `cookie:${cookieUid}` } : undefined,
      getAll: () =>
        cookieUid ? [{ name: "__session", value: `cookie:${cookieUid}` }] : [],
    }),
  },
});

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({
      userId: currentClerkId,
      factorVerificationAge,
      sessionClaims: { fva: factorVerificationAge, sub: currentClerkId },
    }),
    verifyToken: async (token: string) => {
      if (token.startsWith("cookie:")) {
        const uid = token.slice("cookie:".length);
        if (!cookieUid || uid !== cookieUid) throw new Error("invalid cookie");
        return { sub: uid, fva: cookieFva };
      }
      if (token.startsWith("bearer:")) {
        const uid = token.slice("bearer:".length);
        if (!currentClerkId || uid !== currentClerkId) throw new Error("invalid bearer");
        return { sub: uid, fva: factorVerificationAge };
      }
      throw new Error("invalid token");
    },
    clerkClient: async () => ({
      users: {
        getUser: async () => ({
          primaryEmailAddress: null,
          emailAddresses: [],
        }),
      },
    }),
  },
});

process.env.CLERK_SECRET_KEY = "test-clerk-secret";

function bearerRequest(url: string, method: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: {
      Authorization: `Bearer bearer:${currentClerkId}`,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("platform video mutations require Super Admin MFA on every API path", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const videoIds: string[] = [];

  t.after(async () => {
    if (videoIds.length > 0) {
      await client.query(`delete from church_videos where id = any($1::uuid[])`, [videoIds]);
    }
    if (orgIds.length > 0) {
      await client.query(`delete from church_videos where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from church_memberships where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(
        `delete from organization_memberships where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from churches where organization_id = any($1::uuid[])`, [orgIds]);
      await client.query(`delete from subscriptions where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from organizations where id = any($1::uuid[])`, [orgIds]);
    }
    if (userIds.length > 0) {
      await client.query(`delete from security_events where actor_user_id = any($1::uuid[])`, [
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

  async function createUser(label: string, platformRole = "user") {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name, platform_role)
       values ($1, $2, 'Video', $3, $4) returning id, clerk_id, email`,
      [`${label}-${stamp}@video-mfa.test`, `video_${label}_${stamp}`, label, platformRole]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  const superAdmin = await createUser("super", "super_admin");
  const churchAdmin = await createUser("church");
  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Video MFA ${stamp}`, churchAdmin.id]
  );
  const orgId = org.rows[0].id as string;
  orgIds.push(orgId);
  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgId, `video-${stamp}`, `video-${stamp}`]
  );
  const churchId = church.rows[0].id as string;
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [orgId, churchAdmin.id]
  );
  await client.query(
    `insert into church_memberships (organization_id, church_id, user_id, role, status)
     values ($1, $2, $3, 'church_admin', 'active')`,
    [orgId, churchId, churchAdmin.id]
  );

  const { POST } = await import("../src/app/api/videos/route.ts");
  const { PATCH, DELETE } = await import("../src/app/api/videos/[id]/route.ts");
  const { createChurchVideo } = await import("../src/lib/postgres/church-videos.ts");

  const videoBody = {
    contentScope: "platform_public",
    title: `Platform video ${stamp}`,
    externalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    published: true,
  };

  currentClerkId = superAdmin.clerk_id;
  factorVerificationAge = [1, -1];
  cookieUid = null;
  const denied = await POST(
    bearerRequest("http://localhost/api/videos", "POST", videoBody)
  );
  assert.equal(denied.status, 403);
  const deniedBody = (await denied.json()) as { code?: string };
  assert.equal(deniedBody.code, "step_up_required");

  factorVerificationAge = [1, 1];
  const created = await POST(
    bearerRequest("http://localhost/api/videos", "POST", videoBody)
  );
  assert.equal(created.status, 200);
  const createdVideo = (await created.json()) as { id: string };
  videoIds.push(createdVideo.id);

  factorVerificationAge = [1, 20];
  const stalePatch = await PATCH(
    bearerRequest(`http://localhost/api/videos/${createdVideo.id}`, "PATCH", {
      title: "Stale MFA",
    }),
    { params: Promise.resolve({ id: createdVideo.id }) }
  );
  assert.equal(stalePatch.status, 403);

  factorVerificationAge = [1, 1];
  const patched = await PATCH(
    bearerRequest(`http://localhost/api/videos/${createdVideo.id}`, "PATCH", {
      title: `Updated ${stamp}`,
    }),
    { params: Promise.resolve({ id: createdVideo.id }) }
  );
  assert.equal(patched.status, 200);

  cookieUid = churchAdmin.clerk_id;
  cookieFva = [1, 1];
  currentClerkId = superAdmin.clerk_id;
  factorVerificationAge = [1, -1];
  const conflict = await POST(
    bearerRequest("http://localhost/api/videos", "POST", {
      ...videoBody,
      title: `Conflict ${stamp}`,
    })
  );
  assert.equal(conflict.status, 401);

  cookieUid = superAdmin.clerk_id;
  cookieFva = [1, 1];
  currentClerkId = superAdmin.clerk_id;
  factorVerificationAge = [1, -1];
  const bearerWithoutMfa = await POST(
    bearerRequest("http://localhost/api/videos", "POST", {
      ...videoBody,
      title: `Bearer no MFA ${stamp}`,
    })
  );
  assert.equal(bearerWithoutMfa.status, 403);

  await assert.rejects(
    () =>
      createChurchVideo({
        clerkId: superAdmin.clerk_id,
        contentScope: "platform_public",
        title: `Library bypass ${stamp}`,
        externalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      }),
    /Forbidden/
  );

  cookieUid = null;
  currentClerkId = churchAdmin.clerk_id;
  factorVerificationAge = [1, -1];
  const churchCreated = await POST(
    bearerRequest("http://localhost/api/videos", "POST", {
      contentScope: "organization",
      churchId,
      title: `Church video ${stamp}`,
      externalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      published: true,
    })
  );
  assert.equal(churchCreated.status, 200);
  const churchVideo = (await churchCreated.json()) as { id: string };
  videoIds.push(churchVideo.id);

  const churchPatched = await PATCH(
    bearerRequest(`http://localhost/api/videos/${churchVideo.id}`, "PATCH", {
      title: `Church updated ${stamp}`,
    }),
    { params: Promise.resolve({ id: churchVideo.id }) }
  );
  assert.equal(churchPatched.status, 200);

  currentClerkId = superAdmin.clerk_id;
  factorVerificationAge = [1, -1];
  const deniedDelete = await DELETE(
    bearerRequest(`http://localhost/api/videos/${createdVideo.id}`, "DELETE"),
    { params: Promise.resolve({ id: createdVideo.id }) }
  );
  assert.equal(deniedDelete.status, 403);

  factorVerificationAge = [1, 1];
  const deleted = await DELETE(
    bearerRequest(`http://localhost/api/videos/${createdVideo.id}`, "DELETE"),
    { params: Promise.resolve({ id: createdVideo.id }) }
  );
  assert.equal(deleted.status, 200);

  currentClerkId = churchAdmin.clerk_id;
  factorVerificationAge = [1, -1];
  const churchDeleted = await DELETE(
    bearerRequest(`http://localhost/api/videos/${churchVideo.id}`, "DELETE"),
    { params: Promise.resolve({ id: churchVideo.id }) }
  );
  assert.equal(churchDeleted.status, 200);
});
