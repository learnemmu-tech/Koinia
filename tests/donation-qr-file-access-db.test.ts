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

type AuthUser = { uid: string; email: string | undefined } | null;
let currentAuth: AuthUser = null;

mock.module(new URL("../src/lib/email/verify-auth.ts", import.meta.url).href, {
  namedExports: {
    verifyBearerToken: async () => currentAuth,
  },
});

test("private donation QR reads require church review authorization", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const { authorizeStorageFileRead } = await import("../src/lib/storage/file-access.ts");
  const { GET } = await import("../src/app/api/storage/file/[...key]/route.ts");
  const { GET: getPrivateObjectUrl } = await import(
    "../src/app/api/storage/objects/[objectId]/url/route.ts"
  );

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const objectIds: string[] = [];
  const orgIds: string[] = [];

  async function createUser(label: string, platformRole = "user") {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name, platform_role)
       values ($1, $2, 'Qr', $3, $4) returning id, clerk_id, email`,
      [`${label}-${stamp}@qr-access.test`, `qr_${label}_${stamp}`, label, platformRole]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string; email: string };
  }

  t.after(async () => {
    if (objectIds.length > 0) {
      await client.query(
        `update church_donation_methods set qr_stored_object_id = null where qr_stored_object_id = any($1::uuid[])`,
        [objectIds]
      );
      await client.query(`delete from stored_objects where id = any($1::uuid[])`, [objectIds]);
    }
    if (orgIds.length > 0) {
      await client.query(`delete from church_donation_methods where organization_id = any($1::uuid[])`, [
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
      await client.query(`delete from organizations where id = any($1::uuid[])`, [orgIds]);
    }
    if (userIds.length > 0) {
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

  const ownerA = await createUser("ownera");
  const churchAdminA = await createUser("admina");
  const orgAdminA = await createUser("orgadmina");
  const memberA = await createUser("membera");
  const superAdmin = await createUser("super", "super_admin");
  const ownerB = await createUser("ownerb");
  const churchAdminB = await createUser("adminb");

  async function createOrgChurch(ownerId: string, slug: string) {
    const org = await client.query(
      `insert into organizations (name, owner_id) values ($1, $2) returning id`,
      [slug, ownerId]
    );
    const orgId = org.rows[0].id as string;
    orgIds.push(orgId);
    const church = await client.query(
      `insert into churches (organization_id, name, slug, join_slug)
       values ($1, $2, $3, $3) returning id`,
      [orgId, slug, slug]
    );
    return { orgId, churchId: church.rows[0].id as string };
  }

  const tenantA = await createOrgChurch(ownerA.id, `qr-a-${stamp}`);
  const tenantB = await createOrgChurch(ownerB.id, `qr-b-${stamp}`);

  async function addOrgMember(orgId: string, userId: string, role: string) {
    await client.query(
      `insert into organization_memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, 'active')`,
      [orgId, userId, role]
    );
  }
  async function addChurchMember(
    orgId: string,
    churchId: string,
    userId: string,
    role: string
  ) {
    await client.query(
      `insert into church_memberships (organization_id, church_id, user_id, role, status)
       values ($1, $2, $3, $4, 'active')`,
      [orgId, churchId, userId, role]
    );
  }

  await addOrgMember(tenantA.orgId, ownerA.id, "owner");
  await addOrgMember(tenantA.orgId, orgAdminA.id, "org_admin");
  await addChurchMember(tenantA.orgId, tenantA.churchId, churchAdminA.id, "church_admin");
  await addChurchMember(tenantA.orgId, tenantA.churchId, memberA.id, "member");
  await addOrgMember(tenantB.orgId, ownerB.id, "owner");
  await addChurchMember(tenantB.orgId, tenantB.churchId, churchAdminB.id, "church_admin");

  const qrKey = `churches/${tenantA.churchId}/donation-qr/${crypto.randomUUID()}.png`;
  const privateKey = `churches/${tenantA.churchId}/objects/${crypto.randomUUID()}.png`;

  async function insertObject(churchId: string, orgId: string, key: string) {
    const row = await client.query(
      `insert into stored_objects
        (organization_id, church_id, object_key, original_filename, mime_type, extension, size_bytes, visibility, status, purpose, published, ready_at)
       values ($1, $2, $3, 'file.png', 'image/png', 'png', 32, 'private', 'ready', 'image', false, now())
       returning id`,
      [orgId, churchId, key]
    );
    objectIds.push(row.rows[0].id);
    return row.rows[0].id as string;
  }

  const qrObjectId = await insertObject(tenantA.churchId, tenantA.orgId, qrKey);
  await insertObject(tenantA.churchId, tenantA.orgId, privateKey);
  await client.query(
    `insert into church_donation_methods
      (church_id, organization_id, method, enabled, display_name, qr_stored_object_id, upi_id)
     values ($1, $2, 'upi_qr', true, 'QR', $3, 'church@okhdfcbank')`,
    [tenantA.churchId, tenantA.orgId, qrObjectId]
  );

  const request = new Request("http://localhost/api/storage/file");

  currentAuth = null;
  assert.equal(await authorizeStorageFileRead(request, qrKey), false);
  const anonymous = await GET(request, {
    params: Promise.resolve({ key: qrKey.split("/") }),
  });
  assert.equal(anonymous.status, 404);

  currentAuth = { uid: memberA.clerk_id, email: memberA.email };
  assert.equal(await authorizeStorageFileRead(request, qrKey), false);
  assert.equal(await authorizeStorageFileRead(request, privateKey), true);
  const memberQrUrl = await getPrivateObjectUrl(request, {
    params: Promise.resolve({ objectId: qrObjectId }),
  });
  assert.equal(memberQrUrl.status, 404);

  currentAuth = null;
  const anonymousQrUrl = await getPrivateObjectUrl(request, {
    params: Promise.resolve({ objectId: qrObjectId }),
  });
  assert.equal(anonymousQrUrl.status, 401);

  currentAuth = { uid: churchAdminA.clerk_id, email: churchAdminA.email };
  assert.equal(await authorizeStorageFileRead(request, qrKey), true);

  currentAuth = { uid: orgAdminA.clerk_id, email: orgAdminA.email };
  assert.equal(await authorizeStorageFileRead(request, qrKey), true);

  currentAuth = { uid: ownerA.clerk_id, email: ownerA.email };
  assert.equal(await authorizeStorageFileRead(request, qrKey), true);

  currentAuth = { uid: superAdmin.clerk_id, email: superAdmin.email };
  assert.equal(await authorizeStorageFileRead(request, qrKey), true);

  currentAuth = { uid: churchAdminB.clerk_id, email: churchAdminB.email };
  assert.equal(await authorizeStorageFileRead(request, qrKey), false);

  currentAuth = { uid: ownerB.clerk_id, email: ownerB.email };
  assert.equal(await authorizeStorageFileRead(request, qrKey), false);

  const receiving = readFileSync(
    new URL("../src/lib/donations/church-receiving.ts", import.meta.url),
    "utf8"
  );
  assert.match(receiving, /createPresignedGetUrl\(\{ objectKey: object\.key, expiresIn: 300 \}\)/);
  assert.match(receiving, /export async function publicCampaignMethods/);
});
