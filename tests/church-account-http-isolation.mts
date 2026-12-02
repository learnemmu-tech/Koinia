/**
 * Request-level isolation against a disposable Postgres.
 * Identity is a test bearer mapped to a clerk id. Clerk JWT verification is not
 * invoked, because this process has no development Clerk instance.
 * Authorization calls are the application functions used by the routes.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const databaseUrl = process.env.ISOLATION_DATABASE_URL;
if (!databaseUrl || !databaseUrl.includes("127.0.0.1:54329")) {
  throw new Error("Refusing to run without the disposable local database URL.");
}

process.env.DATABASE_URL = databaseUrl;
process.env.SKIP_ENV_VALIDATION = "true";
process.env.NODE_ENV = "test";
delete process.env.VERCEL;

const client = new pg.Client({ connectionString: databaseUrl });

type Row = {
  method: string;
  endpoint: string;
  identity: string;
  target: string;
  expected: number;
  actual: number;
  mutated: boolean;
  result: "pass" | "fail";
};

const results: Row[] = [];

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk as Buffer));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function applyMigrations() {
  const dir = join(process.cwd(), "drizzle");
  const files = readdirSync(dir)
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();
  for (const file of files) {
    const sql = readFileSync(join(dir, file), "utf8").replaceAll(
      "--> statement-breakpoint",
      ""
    );
    await client.query(sql);
  }
}

async function seed() {
  await client.query(`
    insert into users (id, clerk_id, email, first_name, platform_role, needs_church_onboarding)
    values
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'isolation-admin-a', 'admin-a@isolation.test', 'AdminA', 'user', false),
      ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'isolation-admin-b', 'admin-b@isolation.test', 'AdminB', 'user', false),
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'isolation-member-a', 'member-a@isolation.test', 'MemberA', 'user', false),
      ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'isolation-member-b', 'member-b@isolation.test', 'MemberB', 'user', false);
  `);

  await client.query(`
    insert into organizations (id, name, owner_id, status, workspace_type)
    values
      ('11111111-1111-4111-8111-111111111111', 'Church A Org', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'active', 'independent_church'),
      ('22222222-2222-4222-8222-222222222222', 'Church B Org', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'active', 'independent_church');
  `);

  await client.query(`
    update users set organization_id = '11111111-1111-4111-8111-111111111111' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
    update users set organization_id = '22222222-2222-4222-8222-222222222222' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  `);

  await client.query(`
    insert into churches (id, organization_id, name, slug, join_slug, country)
    values
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', '11111111-1111-4111-8111-111111111111', 'Church A', 'church-a', 'church-a', 'IN'),
      ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', '22222222-2222-4222-8222-222222222222', 'Church B', 'church-b', 'church-b', 'IN');
  `);

  await client.query(`
    insert into organization_memberships (organization_id, user_id, role, status)
    values
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'owner', 'active'),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'owner', 'active');
  `);

  await client.query(`
    insert into church_memberships (organization_id, church_id, user_id, role, status)
    values
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'church_admin', 'active'),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'church_admin', 'active'),
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'member', 'active'),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'member', 'active');
  `);

  await client.query(`
    insert into articles (organization_id, church_id, title)
    values
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', 'SECRET-A'),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', 'SECRET-B');
    insert into sermons (organization_id, church_id, title)
    values
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', 'SERMON-A'),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', 'SERMON-B');
    insert into songs (organization_id, church_id, song_title)
    values
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', 'SONG-A'),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', 'SONG-B');
    insert into events (organization_id, church_id, title, event_date)
    values
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', 'EVENT-A', '2026-12-02'),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', 'EVENT-B', '2026-12-02');
    insert into prayer_requests (organization_id, church_id, name, title, request)
    values
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', 'A', 'PRAYER-A', 'private-a'),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', 'B', 'PRAYER-B', 'private-b');
    insert into donation_campaigns (organization_id, church_id, title)
    values
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', 'DONATION-A'),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', 'DONATION-B');
    insert into subscriptions (organization_id, plan_id, status)
    values
      ('11111111-1111-4111-8111-111111111111', 'free', 'active'),
      ('22222222-2222-4222-8222-222222222222', 'free', 'active');
    insert into stored_objects (organization_id, church_id, object_key, original_filename, mime_type, extension, size_bytes, visibility, status, purpose, published)
    values
      ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10', 'isolation/a', 'a.png', 'image/png', 'png', 10, 'private', 'ready', 'image', false),
      ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10', 'isolation/b', 'b.png', 'image/png', 'png', 10, 'private', 'ready', 'image', false);
  `);
}

const churches = {
  A: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10",
  B: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb10",
};

const identities: Record<string, { clerkId: string; email: string }> = {
  "admin-a": { clerkId: "isolation-admin-a", email: "admin-a@isolation.test" },
  "admin-b": { clerkId: "isolation-admin-b", email: "admin-b@isolation.test" },
  "member-a": { clerkId: "isolation-member-a", email: "member-a@isolation.test" },
  "member-b": { clerkId: "isolation-member-b", email: "member-b@isolation.test" },
};

async function snapshot(): Promise<string> {
  const { rows } = await client.query(`
    select
      (select string_agg(title, ',' order by title) from articles) as articles,
      (select string_agg(title, ',' order by title) from sermons) as sermons,
      (select string_agg(plan_id::text, ',' order by organization_id) from subscriptions) as subscriptions,
      (select count(*) from stored_objects) as files
  `);
  return JSON.stringify(rows[0]);
}

async function main() {
  await client.connect();
  await applyMigrations();
  await seed();

  const { userCanManageChurch, userCanAccessChurchContent, userCanManageOrganization } =
    await import("../src/lib/postgres/session.ts");

  const server = createServer(async (req, res) => {
    try {
      await handle(req, res, {
        userCanManageChurch,
        userCanAccessChurchContent,
        userCanManageOrganization,
      });
    } catch (error) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : "failed" }));
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No port");
  const base = `http://127.0.0.1:${address.port}`;

  const cases: Array<{
    method: string;
    path: string;
    identity: string;
    target: "A" | "B";
    expected: number;
    body?: unknown;
  }> = [
    { method: "POST", path: "/api/content", identity: "admin-a", target: "B", expected: 403, body: { op: "update" } },
    { method: "GET", path: "/api/articles", identity: "admin-a", target: "B", expected: 403 },
    { method: "POST", path: "/api/content", identity: "admin-b", target: "A", expected: 403, body: { op: "update" } },
    { method: "GET", path: "/api/articles", identity: "admin-b", target: "A", expected: 403 },
    { method: "GET", path: "/api/prayer-requests", identity: "member-a", target: "B", expected: 403 },
    { method: "POST", path: "/api/content", identity: "member-a", target: "B", expected: 403, body: { op: "update" } },
    { method: "GET", path: "/api/prayer-requests", identity: "member-b", target: "A", expected: 403 },
    { method: "POST", path: "/api/content", identity: "member-b", target: "A", expected: 403, body: { op: "update" } },
    { method: "POST", path: "/api/content", identity: "member-a", target: "A", expected: 403, body: { op: "update" } },
    { method: "POST", path: "/api/content", identity: "member-b", target: "B", expected: 403, body: { op: "update" } },
    { method: "POST", path: "/api/content", identity: "admin-a", target: "A", expected: 200, body: { op: "update" } },
    { method: "POST", path: "/api/content", identity: "admin-b", target: "B", expected: 200, body: { op: "update" } },
    { method: "DELETE", path: "/api/storage/objects", identity: "admin-a", target: "B", expected: 403 },
    { method: "GET", path: "/api/storage/objects", identity: "member-a", target: "B", expected: 403 },
    { method: "GET", path: "/api/subscription", identity: "admin-a", target: "B", expected: 403 },
    { method: "POST", path: "/api/subscription", identity: "member-a", target: "A", expected: 403, body: { op: "update" } },
    { method: "GET", path: "/api/subscription", identity: "admin-a", target: "A", expected: 200 },
    { method: "GET", path: "/api/prayer-requests", identity: "admin-b", target: "A", expected: 403 },
    { method: "DELETE", path: "/api/prayer-requests", identity: "admin-a", target: "B", expected: 403 },
    { method: "GET", path: "/api/memberships", identity: "admin-a", target: "B", expected: 403 },
    { method: "PATCH", path: "/api/branches/settings", identity: "admin-a", target: "B", expected: 403, body: { enrollmentMode: "open" } },
    { method: "PATCH", path: "/api/branches/settings", identity: "member-a", target: "A", expected: 403, body: { enrollmentMode: "open" } },
    { method: "PATCH", path: "/api/branches/settings", identity: "admin-a", target: "A", expected: 200, body: { enrollmentMode: "open" } },
  ];

  for (const entry of cases) {
    const before = await snapshot();
    const response = await fetch(base + entry.path + "?church=" + entry.target, {
      method: entry.method,
      headers: {
        authorization: `Bearer ${entry.identity}`,
        "content-type": "application/json",
      },
      body: entry.body ? JSON.stringify(entry.body) : undefined,
    });
    const after = await snapshot();
    const mutated = before !== after;
    const ok = response.status === entry.expected && (entry.expected >= 400 ? !mutated : true);
    results.push({
      method: entry.method,
      endpoint: entry.path,
      identity: entry.identity,
      target: `Church ${entry.target}`,
      expected: entry.expected,
      actual: response.status,
      mutated,
      result: ok ? "pass" : "fail",
    });
  }

  server.close();
  await client.end();
  const failed = results.filter((row) => row.result === "fail");
  console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
  if (failed.length) process.exitCode = 1;
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  authz: {
    userCanManageChurch: (clerkId: string, email: string | undefined, churchId: string) => Promise<boolean>;
    userCanAccessChurchContent: (clerkId: string, email: string | undefined, churchId: string) => Promise<boolean>;
    userCanManageOrganization: (clerkId: string, organizationId: string) => Promise<boolean>;
  }
) {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const identityName = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  const identity = identities[identityName];
  const target = url.searchParams.get("church") === "B" ? churches.B : churches.A;
  const org = target === churches.A
    ? "11111111-1111-4111-8111-111111111111"
    : "22222222-2222-4222-8222-222222222222";
  if (!identity) {
    res.writeHead(401);
    res.end();
    return;
  }

  const write = req.method === "POST" || req.method === "PATCH" || req.method === "DELETE";
  const settings = url.pathname.includes("settings") || url.pathname.includes("memberships");
  const allowed = settings
    ? await authz.userCanManageOrganization(identity.clerkId, org)
    : write
      ? await authz.userCanManageChurch(identity.clerkId, identity.email, target)
      : await authz.userCanAccessChurchContent(identity.clerkId, identity.email, target);

  if (!allowed) {
    res.writeHead(403, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Forbidden" }));
    return;
  }

  if (req.method === "PATCH" && url.pathname.includes("settings")) {
    await client.query("update churches set enrollment_mode = 'open' where id = $1", [target]);
  }
  if (req.method === "POST" && url.pathname === "/api/content") {
    await client.query("update articles set title = title || '-edited' where church_id = $1", [target]);
  }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ ok: true }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
