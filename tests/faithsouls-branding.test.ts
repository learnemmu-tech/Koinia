import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..");

const allowed = [
  "package.json",
  "package-lock.json",
  "drizzle.config.ts",
  "next.config.ts",
  "next.config.mjs",
  "src/lib/calendar/ics.ts",
  "src/lib/templates/custom-domains.ts",
  "src/lib/shepherd/",
];

function walk(dir: string, files: string[] = []) {
  for (const entry of readdirSync(dir)) {
    if (
      entry === "node_modules" ||
      entry === ".git" ||
      entry === ".next" ||
      entry === "dist"
    ) {
      continue;
    }
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walk(full, files);
      continue;
    }
    if (/\.(ts|tsx|json|md|html)$/.test(entry)) files.push(full);
  }
  return files;
}

test("user-facing sources do not contain FaithConnectHub branding", () => {
  const files = walk(join(root, "src")).concat([
    join(root, "messages/en.json"),
    join(root, "messages/es.json"),
    join(root, "messages/te.json"),
  ]);

  const hits: string[] = [];
  for (const file of files) {
    const rel = relative(root, file).replaceAll("\\", "/");
    if (allowed.some((prefix) => rel === prefix || rel.startsWith(prefix))) {
      continue;
    }
    const text = readFileSync(file, "utf8");
    if (text.includes("FaithConnectHub") || text.includes("FaithConnect")) hits.push(rel);
  }

  assert.deepEqual(hits, []);
});
