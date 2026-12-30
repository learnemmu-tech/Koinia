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

let currentUserId: string | null = null;

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({ userId: currentUserId }),
    verifyToken: async () => ({ sub: currentUserId }),
  },
});

test("notification actions use the signed-in Clerk session", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const {
    fetchUserNotifications,
    markNotificationReadAction,
    markAllNotificationsReadAction,
  } = await import("../src/lib/notification-actions.ts");

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const notificationIds: string[] = [];

  async function createUser(label: string) {
    const row = await client.query(
      `insert into users (email, clerk_id, first_name, last_name)
       values ($1, $2, 'Notify', $3) returning id, clerk_id`,
      [`${label}-${stamp}@notify-auth.test`, `notify_${label}_${stamp}`, label]
    );
    userIds.push(row.rows[0].id);
    return row.rows[0] as { id: string; clerk_id: string };
  }

  t.after(async () => {
    if (notificationIds.length > 0) {
      await client.query(`delete from notification_reads where notification_id = any($1::uuid[])`, [
        notificationIds,
      ]);
      await client.query(`delete from notifications where id = any($1::uuid[])`, [notificationIds]);
    }
    if (userIds.length > 0) {
      await client.query(`delete from church_memberships where user_id = any($1::uuid[])`, [userIds]);
      await client.query(`delete from organization_memberships where user_id = any($1::uuid[])`, [
        userIds,
      ]);
      await client.query(`delete from churches where organization_id in (select id from organizations where owner_id = any($1::uuid[]))`, [
        userIds,
      ]);
      await client.query(`delete from organizations where owner_id = any($1::uuid[])`, [userIds]);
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

  const userA = await createUser("usera");
  const userB = await createUser("userb");
  const churchAdmin = await createUser("admin");

  const org = await client.query(
    `insert into organizations (name, owner_id) values ($1, $2) returning id`,
    [`Notify auth ${stamp}`, churchAdmin.id]
  );
  const orgId = org.rows[0].id as string;
  const church = await client.query(
    `insert into churches (organization_id, name, slug, join_slug)
     values ($1, $2, $3, $3) returning id`,
    [orgId, `notify-${stamp}`, `notify-${stamp}`]
  );
  const churchId = church.rows[0].id as string;

  await client.query(
    `insert into organization_memberships (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active')`,
    [orgId, churchAdmin.id]
  );
  for (const person of [userA, userB, churchAdmin]) {
    await client.query(
      `insert into church_memberships (organization_id, church_id, user_id, role, status)
       values ($1, $2, $3, $4, 'active')`,
      [
        orgId,
        churchId,
        person.id,
        person.id === churchAdmin.id ? "church_admin" : "member",
      ]
    );
  }

  async function insertNotification(userId: string, title: string) {
    const row = await client.query(
      `insert into notifications (organization_id, church_id, user_id, type, title, message)
       values ($1, $2, $3, 'song', $4, $5) returning id`,
      [orgId, churchId, userId, title, `${title} body`]
    );
    notificationIds.push(row.rows[0].id);
    return row.rows[0].id as string;
  }

  const noteA = await insertNotification(userA.id, "User A notice");
  const noteB = await insertNotification(userB.id, "User B notice");
  const noteAdmin = await insertNotification(churchAdmin.id, "Admin notice");

  currentUserId = null;
  assert.deepEqual(await fetchUserNotifications(userA.clerk_id), []);
  await markNotificationReadAction(userA.clerk_id, noteA);
  const anonymousReads = await client.query(
    `select 1 from notification_reads where notification_id = $1`,
    [noteA]
  );
  assert.equal(anonymousReads.rowCount, 0);

  currentUserId = userA.clerk_id;
  const own = await fetchUserNotifications(userB.clerk_id);
  assert.equal(own.some((item) => item.id === noteA), true);
  assert.equal(own.some((item) => item.id === noteB), false);
  assert.equal(own.some((item) => item.title === "User B notice"), false);

  await markNotificationReadAction(userB.clerk_id, noteB);
  const stolenRead = await client.query(
    `select user_id from notification_reads where notification_id = $1`,
    [noteB]
  );
  assert.equal(stolenRead.rowCount, 0);

  await markNotificationReadAction(userA.clerk_id, noteA);
  const ownRead = await client.query(
    `select user_id from notification_reads where notification_id = $1`,
    [noteA]
  );
  assert.equal(ownRead.rowCount, 1);
  assert.equal(ownRead.rows[0].user_id, userA.id);

  const afterRead = await fetchUserNotifications();
  assert.equal(afterRead.find((item) => item.id === noteA)?.read, true);

  currentUserId = churchAdmin.clerk_id;
  const adminNotes = await fetchUserNotifications(userA.clerk_id);
  assert.equal(adminNotes.some((item) => item.id === noteAdmin), true);
  assert.equal(adminNotes.some((item) => item.id === noteA), false);
  assert.equal(adminNotes.some((item) => item.id === noteB), false);
  await markAllNotificationsReadAction(userA.clerk_id, [noteA, noteB, noteAdmin]);
  const adminRead = await client.query(
    `select notification_id from notification_reads where user_id = $1`,
    [churchAdmin.id]
  );
  assert.deepEqual(
    adminRead.rows.map((row) => row.notification_id),
    [noteAdmin]
  );
});
