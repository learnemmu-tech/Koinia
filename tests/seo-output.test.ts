import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const robots = readFileSync(new URL("../src/app/robots.ts", import.meta.url), "utf8");
const sitemap = readFileSync(new URL("../src/app/sitemap.ts", import.meta.url), "utf8");
const seo = readFileSync(new URL("../src/lib/seo.ts", import.meta.url), "utf8");
const marketingMeta = readFileSync(
  new URL("../src/lib/marketing/metadata.ts", import.meta.url),
  "utf8"
);

test("robots and sitemap publish the canonical www origin", () => {
  assert.equal(robots.includes("https://www.faithsouls.com/sitemap.xml") || robots.includes("`${MARKETING_ORIGIN}/sitemap.xml`"), true);
  assert.equal(robots.includes('host: "www.faithsouls.com"'), true);
  assert.equal(robots.includes("app.faithsouls.com/sitemap"), false);
  assert.equal(sitemap.includes("absoluteUrl("), false);
  assert.equal(sitemap.includes("MARKETING_ORIGIN"), true);
  assert.equal(sitemap.includes("/privacy"), false);
  assert.equal(sitemap.includes("/terms"), false);
  assert.equal(sitemap.includes("MARKETING_PUBLIC_PATHS"), true);
  assert.equal(sitemap.includes("/search"), false);
  assert.equal(sitemap.includes("/donations/success"), false);
});

test("structured data omits SearchAction and unapproved logos", () => {
  assert.equal(seo.includes("SearchAction"), false);
  assert.equal(seo.includes("potentialAction"), false);
  assert.equal(seo.includes("logo:"), false);
  assert.equal(seo.includes("MARKETING_ORIGIN"), true);
});

test("marketing metadata canonicals stay on the www origin", () => {
  assert.equal(marketingMeta.includes("MARKETING_ORIGIN"), true);
  assert.equal(marketingMeta.includes("app.faithsouls.com"), false);
});
