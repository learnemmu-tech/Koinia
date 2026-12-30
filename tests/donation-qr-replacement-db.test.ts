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

let putShouldFail = false;
let deleteShouldFail = false;
const deletedKeys: string[] = [];

mock.module(new URL("../src/lib/storage/s3.ts", import.meta.url).href, {
  namedExports: {
    putObjectBytes: async () => {
      if (putShouldFail) throw new Error("s3 put failed");
    },
    deleteStoredObject: async (objectKey: string) => {
      if (deleteShouldFail) throw new Error("s3 delete failed");
      deletedKeys.push(objectKey);
      return "deleted";
    },
    createPresignedGetUrl: async () => "https://example.test/qr",
    createPresignedPutUrl: async () => "https://example.test/put",
    getS3Client: () => ({}),
    getS3Bucket: () => "test-bucket",
    headStoredObject: async () => ({ ContentLength: 32 }),
    readObject: async () => ({}),
    readObjectPrefix: async () => Buffer.alloc(0),
    readObjectSha256: async () => "a".repeat(64),
  },
});

mock.module(new URL("../src/lib/donations/upi-qr.ts", import.meta.url).href, {
  namedExports: {
    decodeUpiQrImage: async () => ({
      upiId: "church@okhdfcbank",
      payeeName: "Test Church",
    }),
  },
});

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]);

test("donation QR replacement keeps a usable QR and cleans unshared objects", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const { saveChurchQrImage } = await import("../src/lib/donations/church-receiving.ts");

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  t.after(async () => {
    if (orgIds.length > 0) {
      await client.query(
        `update donations set evidence_stored_object_id = null
         where church_id in (select id from churches where organization_id = any($1::uuid[]))`,
        [orgIds]
      );
      await client.query(`delete from donations where organization_id = any($1::uuid[])`, [orgIds]);
      await client.query(
        `delete from donation_campaigns where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(
        `update church_donation_methods set qr_stored_object_id = null where organization_id = any($1::uuid[])`,
        [orgIds]
      );
      await client.query(`delete from church_donation_methods where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from church_donation_profiles where organization_id = any($1::uuid[])`, [
        orgIds,
      ]);
      await client.query(`delete from stored_objects where organization_id = any($1::uuid[])`, [orgIds]);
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

  const owner = await client.query(
    `insert into users (email, clerk_id, first_name, last_name)
     values ($1, $2, 'Qr', 'Owner') returning id, clerk_id`,
    [`owner-${stamp}@qr-replace.test`, `qr_replace_${stamp}`]
  );
  userIds.push(owner.rows[0].id);
  const clerkId = owner.rows[0].clerk_id as string;

  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`QR replace ${stamp}`, owner.rows[0].id]
  );
  const orgId = org.rows[0].id as string;
  orgIds.push(orgId);
  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [orgId, owner.rows[0].id]
  );

  async function createChurch(slug: string) {
    const church = await client.query(
      `insert into churches (organization_id, name, slug, join_slug)
       values ($1, $2, $3, $3) returning id`,
      [orgId, slug, slug]
    );
    return church.rows[0].id as string;
  }

  const churchA = await createChurch(`qr-replace-a-${stamp}`);
  const churchB = await createChurch(`qr-replace-b-${stamp}`);

  putShouldFail = false;
  deleteShouldFail = false;
  deletedKeys.length = 0;

  const first = await saveChurchQrImage({
    clerkId,
    churchId: churchA,
    fileName: "qr.png",
    mimeType: "image/png",
    bytes: PNG,
    confirmDetails: true,
    confirmMismatch: false,
  });
  const firstObject = await client.query(
    `select id, object_key from stored_objects where id = $1`,
    [first.storedObjectId]
  );
  assert.equal(firstObject.rowCount, 1);

  const second = await saveChurchQrImage({
    clerkId,
    churchId: churchA,
    fileName: "qr.png",
    mimeType: "image/png",
    bytes: PNG,
    confirmDetails: true,
    confirmMismatch: false,
  });
  assert.notEqual(second.storedObjectId, first.storedObjectId);
  const methodAfterReplace = await client.query(
    `select qr_stored_object_id from church_donation_methods
     where church_id = $1 and method = 'upi_qr'`,
    [churchA]
  );
  assert.equal(methodAfterReplace.rows[0].qr_stored_object_id, second.storedObjectId);
  const oldGone = await client.query(`select id from stored_objects where id = $1`, [
    first.storedObjectId,
  ]);
  assert.equal(oldGone.rowCount, 0);
  assert.equal(deletedKeys.includes(firstObject.rows[0].object_key), true);

  const currentBeforeFail = second.storedObjectId;
  putShouldFail = true;
  await assert.rejects(
    () =>
      saveChurchQrImage({
        clerkId,
        churchId: churchA,
        fileName: "qr.png",
        mimeType: "image/png",
        bytes: PNG,
        confirmDetails: true,
        confirmMismatch: false,
      }),
    /Could not store the QR image/
  );
  putShouldFail = false;
  const methodAfterFailedUpload = await client.query(
    `select qr_stored_object_id from church_donation_methods
     where church_id = $1 and method = 'upi_qr'`,
    [churchA]
  );
  assert.equal(methodAfterFailedUpload.rows[0].qr_stored_object_id, currentBeforeFail);
  const currentStillThere = await client.query(`select id from stored_objects where id = $1`, [
    currentBeforeFail,
  ]);
  assert.equal(currentStillThere.rowCount, 1);

  deleteShouldFail = true;
  const third = await saveChurchQrImage({
    clerkId,
    churchId: churchA,
    fileName: "qr.png",
    mimeType: "image/png",
    bytes: PNG,
    confirmDetails: true,
    confirmMismatch: false,
  });
  deleteShouldFail = false;
  const methodAfterCleanupFail = await client.query(
    `select qr_stored_object_id from church_donation_methods
     where church_id = $1 and method = 'upi_qr'`,
    [churchA]
  );
  assert.equal(methodAfterCleanupFail.rows[0].qr_stored_object_id, third.storedObjectId);
  const newReady = await client.query(
    `select status from stored_objects where id = $1`,
    [third.storedObjectId]
  );
  assert.equal(newReady.rows[0].status, "ready");

  const shared = await saveChurchQrImage({
    clerkId,
    churchId: churchB,
    fileName: "qr.png",
    mimeType: "image/png",
    bytes: PNG,
    confirmDetails: true,
    confirmMismatch: false,
  });
  await client.query(
    `update church_donation_methods
     set qr_stored_object_id = $1
     where church_id = $2 and method = 'upi_qr'`,
    [third.storedObjectId, churchB]
  );
  const replacement = await saveChurchQrImage({
    clerkId,
    churchId: churchA,
    fileName: "qr.png",
    mimeType: "image/png",
    bytes: PNG,
    confirmDetails: true,
    confirmMismatch: false,
  });
  assert.notEqual(replacement.storedObjectId, third.storedObjectId);
  const sharedStillPresent = await client.query(`select id from stored_objects where id = $1`, [
    third.storedObjectId,
  ]);
  assert.equal(sharedStillPresent.rowCount, 1);
  const churchBMethod = await client.query(
    `select qr_stored_object_id from church_donation_methods
     where church_id = $1 and method = 'upi_qr'`,
    [churchB]
  );
  assert.equal(churchBMethod.rows[0].qr_stored_object_id, third.storedObjectId);
  assert.equal(shared.storedObjectId.length > 0, true);
});
