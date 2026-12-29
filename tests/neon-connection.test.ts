import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import {
  connectionConfigHost,
  isRdsDatabaseHost,
  neonConnectionConfig,
} from "../src/db/neon-connection.ts";

const root = process.cwd();
const rdsUrl =
  "postgresql://appuser:secret@faithsouls-prod.abcd1234.ap-south-1.rds.amazonaws.com:5432/faithsouls?sslmode=require";
const neonUrl =
  "postgresql://neondb_owner:secret@ep-preview-example.us-east-2.aws.neon.tech/neondb?sslmode=require";
const neonUrlWithoutSsl =
  "postgresql://neondb_owner:secret@ep-preview-example.us-east-2.aws.neon.tech/neondb";
const neonPoolerUrl =
  "postgresql://neondb_owner:secret@ep-preview-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";
const localUrl = "postgresql://postgres:secret@localhost:5432/ebenezer_test";

function withEnv(
  values: { VERCEL?: string; VERCEL_ENV?: string },
  run: () => void
) {
  const previous = {
    VERCEL: process.env.VERCEL,
    VERCEL_ENV: process.env.VERCEL_ENV,
  };
  if (values.VERCEL === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = values.VERCEL;
  if (values.VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = values.VERCEL_ENV;
  try {
    run();
  } finally {
    if (previous.VERCEL === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous.VERCEL;
    if (previous.VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previous.VERCEL_ENV;
  }
}

test("RDS host detection accepts AWS RDS and rejects Neon and local hosts", () => {
  assert.equal(
    isRdsDatabaseHost("faithsouls-prod.abcd1234.ap-south-1.rds.amazonaws.com"),
    true
  );
  assert.equal(
    isRdsDatabaseHost("ep-preview-example-pooler.us-east-2.aws.neon.tech"),
    false
  );
  assert.equal(isRdsDatabaseHost("localhost"), false);
});

test("local development keeps a connection string and does not load the RDS CA", () => {
  withEnv({}, () => {
    const local = neonConnectionConfig(localUrl);
    assert.equal(local.connectionString, localUrl);
    assert.equal(local.ssl, undefined);
    assert.equal(local.host, undefined);

    const neon = neonConnectionConfig(neonUrl);
    assert.match(neon.connectionString ?? "", /ep-preview-example-pooler/);
    assert.match(neon.connectionString ?? "", /sslmode=verify-full/);
    assert.equal(neon.ssl, undefined);
  });
});

test("Vercel Production RDS keeps verified TLS with the RDS CA bundle", () => {
  withEnv({ VERCEL: "1", VERCEL_ENV: "production" }, () => {
    const config = neonConnectionConfig(rdsUrl);
    const ca = readFileSync(join(root, "global-bundle.pem"), "utf8");

    assert.equal(
      config.host,
      "faithsouls-prod.abcd1234.ap-south-1.rds.amazonaws.com"
    );
    assert.equal(config.database, "faithsouls");
    assert.equal(config.connectionString, undefined);
    assert.equal(typeof config.ssl, "object");
    if (!config.ssl || typeof config.ssl === "boolean") {
      throw new Error("Production RDS SSL config is missing.");
    }
    assert.equal(config.ssl.rejectUnauthorized, true);
    assert.equal(
      config.ssl.servername,
      "faithsouls-prod.abcd1234.ap-south-1.rds.amazonaws.com"
    );
    assert.equal(config.ssl.ca, ca);
    assert.match(ca, /BEGIN CERTIFICATE/);
    assert.doesNotMatch(config.host ?? "", /neon\.tech/);
  });
});

test("Vercel Preview Neon uses Neon TLS and does not load the RDS CA", () => {
  withEnv({ VERCEL: "1", VERCEL_ENV: "preview" }, () => {
    const config = neonConnectionConfig(neonUrl);
    assert.equal(config.ssl, undefined);
    assert.equal(config.host, undefined);
    assert.match(
      config.connectionString ?? "",
      /ep-preview-example-pooler\.us-east-2\.aws\.neon\.tech/
    );
    assert.match(config.connectionString ?? "", /sslmode=verify-full/);
    assert.doesNotMatch(config.connectionString ?? "", /rds\.amazonaws\.com/);
    assert.equal(
      connectionConfigHost(config),
      "ep-preview-example-pooler.us-east-2.aws.neon.tech"
    );
  });
});

test("Vercel Preview Neon adds verified TLS when DATABASE_URL omits sslmode", () => {
  withEnv({ VERCEL: "1", VERCEL_ENV: "preview" }, () => {
    const config = neonConnectionConfig(neonUrlWithoutSsl);
    assert.equal(config.ssl, undefined);
    assert.match(config.connectionString ?? "", /sslmode=verify-full/);
    assert.doesNotMatch(config.connectionString ?? "", /sslmode=require/);
    assert.doesNotMatch(config.connectionString ?? "", /rejectUnauthorized=false/);
  });
});

test("already-pooled Neon hostname is not rewritten again", () => {
  withEnv({ VERCEL: "1", VERCEL_ENV: "preview" }, () => {
    const config = neonConnectionConfig(neonPoolerUrl);
    assert.match(
      config.connectionString ?? "",
      /@ep-preview-example-pooler\.us-east-2\.aws\.neon\.tech\//
    );
    assert.doesNotMatch(
      config.connectionString ?? "",
      /ep-preview-example-pooler-pooler/
    );
    assert.equal(
      connectionConfigHost(config),
      "ep-preview-example-pooler.us-east-2.aws.neon.tech"
    );
  });
});

test("runtime connection source keeps certificate verification enabled", () => {
  const source = readFileSync(join(root, "src/db/neon-connection.ts"), "utf8");
  assert.match(source, /rejectUnauthorized:\s*true/);
  assert.doesNotMatch(source, /rejectUnauthorized:\s*false/);
  assert.match(source, /isRdsDatabaseHost/);
  assert.match(source, /global-bundle\.pem/);
});
