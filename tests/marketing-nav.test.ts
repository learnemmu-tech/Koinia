import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("marketing nav labels and child destinations remain in header menus", () => {
  const config = readFileSync(
    new URL("../src/config/marketing.ts", import.meta.url),
    "utf8"
  );
  const desktop = readFileSync(
    new URL("../src/components/marketing/marketing-desktop-nav.tsx", import.meta.url),
    "utf8"
  );
  const mega = readFileSync(
    new URL("../src/components/marketing/marketing-mega-menu.tsx", import.meta.url),
    "utf8"
  );
  const mobile = readFileSync(
    new URL("../src/components/marketing/marketing-mobile-nav.tsx", import.meta.url),
    "utf8"
  );

  for (const label of [
    "Platform",
    "Features",
    "Solutions",
    "Pricing",
    "Resources",
  ]) {
    assert.equal(config.includes(`label: "${label}"`), true);
  }
  // About and Contact moved out of the header; footer keeps them.
  assert.equal(config.includes(`label: "About", href`), false);
  const footer = readFileSync(
    new URL("../src/components/marketing/marketing-footer.tsx", import.meta.url),
    "utf8"
  );
  assert.equal(footer.includes(`href: "/about"`), true);
  assert.equal(footer.includes(`href: "/contact"`), true);

  assert.equal(desktop.includes("MARKETING_NAV"), true);
  assert.equal(mobile.includes("MARKETING_NAV"), true);
  assert.equal(mega.includes("item.label"), true);
  assert.equal(mega.includes("item.description"), true);
  assert.equal(mega.includes("item.href"), true);
});
