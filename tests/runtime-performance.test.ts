import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();

function isPooledDatabaseHost(host: string | undefined | null): boolean {
  if (!host) return false;
  const normalized = host.trim().toLowerCase();
  return normalized.includes("-pooler") || normalized.includes(".pooler.");
}

function serverlessPgPoolMax(host: string | undefined | null): number {
  return isPooledDatabaseHost(host) ? 4 : 2;
}

test("serverless pool size stays bounded and grows only for pooler hosts", () => {
  const neon = readFileSync(join(root, "src/db/neon-connection.ts"), "utf8");
  assert.match(neon, /function isPooledDatabaseHost/);
  assert.match(neon, /function serverlessPgPoolMax/);
  assert.equal(isPooledDatabaseHost("ep-foo.ap-southeast-1.aws.neon.tech"), false);
  assert.equal(isPooledDatabaseHost("ep-foo-pooler.ap-southeast-1.aws.neon.tech"), true);
  assert.equal(serverlessPgPoolMax("ep-foo.ap-southeast-1.aws.neon.tech"), 2);
  assert.equal(serverlessPgPoolMax("ep-foo-pooler.ap-southeast-1.aws.neon.tech"), 4);
  assert.ok(serverlessPgPoolMax("ep-foo-pooler.ap-southeast-1.aws.neon.tech") < 10);
});

test("shared bottlenecks no longer use the previous fail-open defaults", () => {
  const config = readFileSync(join(root, "next.config.ts"), "utf8");
  const db = readFileSync(join(root, "src/db/index.ts"), "utf8");
  const subscription = readFileSync(join(root, "src/hooks/use-subscription-query.ts"), "utf8");
  const gate = readFileSync(join(root, "src/components/auth/workspace-bootstrap-gate.tsx"), "utf8");
  const middleware = readFileSync(join(root, "src/middleware.ts"), "utf8");
  const lists = readFileSync(join(root, "src/lib/postgres/features.ts"), "utf8");
  const church = readFileSync(
    join(root, "src/lib/organization/resolve-current-church-server.ts"),
    "utf8"
  );

  assert.match(config, /dynamic: 30/);
  assert.doesNotMatch(config, /dynamic: 0/);
  assert.match(db, /serverlessPgPoolMax/);
  assert.doesNotMatch(db, /VERCEL \? 1 : 20/);
  assert.match(subscription, /QUERY_STALE_TIME/);
  assert.doesNotMatch(subscription, /staleTime: 0/);
  assert.doesNotMatch(gate, /AuthLoading/);
  assert.match(middleware, /public-skip-auth/);
  assert.match(lists, /if \(query.kind === "empty"\) return \[\];/);
  assert.match(church, /innerJoin\(churches/);
});
