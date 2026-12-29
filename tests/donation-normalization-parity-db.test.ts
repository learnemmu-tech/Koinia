import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import pg from "pg";

import { normalizeDatabaseUrl } from "../src/db/normalize-database-url.ts";
import { normalizePaymentReference } from "../src/lib/donations/receiving-validation.ts";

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

const SQL_NORMALIZE = `
  translate(
    regexp_replace(
      $1::text,
      '['
        || chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(32)
        || chr(160) || chr(5760)
        || chr(8192) || chr(8193) || chr(8194) || chr(8195)
        || chr(8196) || chr(8197) || chr(8198) || chr(8199)
        || chr(8200) || chr(8201) || chr(8202)
        || chr(8232) || chr(8233) || chr(8239)
        || chr(8287) || chr(12288) || chr(65279)
      || ']+',
      '',
      'g'
    ),
    'abcdefghijklmnopqrstuvwxyz',
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  )
`;

test("JavaScript and PostgreSQL payment-reference normalization stay in parity", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  t.after(async () => {
    await client.end().catch(() => undefined);
  });
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  const installed = await client.query(
    `select proname from pg_proc where proname = 'normalize_donation_payment_reference'`
  );

  const samples = [
    "",
    "   ",
    "\t\n",
    "  utr 123  ",
    "UTR\t123",
    "utr\n123",
    "utr\r\n123",
    "UTR\u00a0123",
    "UTR\u1680123",
    "UTR\u2000123",
    "UTR\u2003123",
    "UTR\u200a123",
    "UTR\u2028123",
    "UTR\u2029123",
    "UTR\u202f123",
    "UTR\u205f123",
    "UTR\u3000123",
    "UTR\ufeff123",
    "utr123",
    "UtR123",
    "ßeta",
    "İUTR",
  ];

  const mismatches: Array<{ sample: string; js: string; sql: string }> = [];
  for (const sample of samples) {
    const sqlValue = await client.query(`select ${SQL_NORMALIZE} as value`, [sample]);
    const js = normalizePaymentReference(sample);
    const sql = String(sqlValue.rows[0].value ?? "");
    if (js !== sql) mismatches.push({ sample: JSON.stringify(sample), js, sql });
  }

  const jsWhitespace: number[] = [];
  for (let code = 0; code <= 0xffff; code += 1) {
    if (code >= 55296 && code <= 57343) continue;
    if (/\s/.test(String.fromCharCode(code))) jsWhitespace.push(code);
  }
  const sqlWhitespaceResult = await client.query(
    `select code
     from generate_series(1, 65535) as code
     where (code < 55296 or code > 57343)
       and ${SQL_NORMALIZE.replace("$1::text", "('A' || chr(code) || 'B')")} = 'AB'
     order by code`
  );
  const sqlWhitespace = sqlWhitespaceResult.rows.map((row) => Number(row.code));

  const jsOnly = jsWhitespace.filter((code) => !sqlWhitespace.includes(code));
  const sqlOnly = sqlWhitespace.filter((code) => !jsWhitespace.includes(code));

  console.log(
    JSON.stringify({
      database: "ebenezer_test",
      functionInstalled: installed.rows.length > 0,
      sampleMismatches: mismatches,
      jsWhitespaceCount: jsWhitespace.length,
      sqlWhitespaceCount: sqlWhitespace.length,
      jsOnly,
      sqlOnly,
    })
  );

  assert.deepEqual(mismatches, []);
  assert.deepEqual(jsOnly, []);
  assert.deepEqual(sqlOnly, []);
});
