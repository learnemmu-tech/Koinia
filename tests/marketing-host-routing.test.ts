import assert from "node:assert/strict";
import test from "node:test";

import {
  isMarketingApexHost,
  isMarketingInternalPath,
  marketingHostDecision,
  resolveSharedHostSession,
} from "../src/lib/marketing/host-routing.ts";

const APP = "https://app.faithsouls.com";

function decide(hostname: string, pathname: string, search = "", nodeEnv = "production") {
  return marketingHostDecision({ hostname, pathname, search, appOrigin: APP, nodeEnv });
}

test("apex marketing paths rewrite to the internal marketing route", () => {
  assert.deepEqual(decide("faithsouls.com", "/"), { action: "rewrite", pathname: "/marketing" });
  for (const path of ["/features", "/pricing", "/about", "/contact", "/faq"]) {
    assert.deepEqual(decide("faithsouls.com", path), {
      action: "rewrite",
      pathname: `/marketing${path}`,
    });
  }
  assert.deepEqual(decide("faithsouls.com", "/pricing/"), {
    action: "rewrite",
    pathname: "/marketing/pricing",
  });
});

test("apex passes through API, webhooks, Next internals, church sites, legal, and SEO files", () => {
  for (const path of [
    "/api/webhooks/razorpay",
    "/api/webhooks/stripe",
    "/api/contact",
    "/api/og",
    "/_next/static/chunk.js",
    "/c/grace-church",
    "/c/grace-church/events",
    "/legal",
    "/legal/privacy",
    "/robots.txt",
    "/sitemap.xml",
    "/images/logo.png",
  ]) {
    assert.deepEqual(decide("faithsouls.com", path), { action: "none" }, path);
  }
});

test("apex redirects application paths to the app host with path and query", () => {
  assert.deepEqual(decide("faithsouls.com", "/dashboard/billing", "?tab=plans"), {
    action: "redirect",
    location: "https://app.faithsouls.com/dashboard/billing?tab=plans",
  });
  for (const path of ["/signin", "/signup", "/onboarding", "/settings/billing", "/songs", "/auth/continue"]) {
    assert.deepEqual(decide("faithsouls.com", path), {
      action: "redirect",
      location: `${APP}${path}`,
    });
  }
});

test("apex never exposes the internal /marketing prefix", () => {
  assert.deepEqual(decide("faithsouls.com", "/marketing/pricing", "?a=1"), {
    action: "redirect",
    location: "/pricing?a=1",
  });
  assert.deepEqual(decide("faithsouls.com", "/marketing"), { action: "redirect", location: "/" });
});

test("www serves the same content as the apex and never redirects to it", () => {
  assert.deepEqual(decide("www.faithsouls.com", "/"), { action: "rewrite", pathname: "/marketing" });
  assert.deepEqual(decide("www.faithsouls.com", "/pricing", "?ref=x"), {
    action: "rewrite",
    pathname: "/marketing/pricing",
  });
  assert.deepEqual(decide("www.faithsouls.com", "/api/webhooks/razorpay"), { action: "none" });
  assert.deepEqual(decide("www.faithsouls.com", "/signin"), {
    action: "redirect",
    location: `${APP}/signin`,
  });
});

test("marketing hosts never redirect to themselves when the app shares the domain", () => {
  for (const appOrigin of ["https://faithsouls.com", "https://www.faithsouls.com/", ""]) {
    for (const hostname of ["faithsouls.com", "www.faithsouls.com"]) {
      for (const path of ["/", "/signin", "/dashboard"]) {
        const decision = marketingHostDecision({
          hostname,
          pathname: path,
          search: "",
          appOrigin,
          nodeEnv: "production",
        });
        assert.notEqual(decision.action, "redirect", `${hostname}${path} with ${appOrigin}`);
      }
    }
  }
});

test("app host keeps existing behaviour and sends internal marketing paths to the apex", () => {
  for (const path of ["/", "/pricing", "/about", "/signin", "/dashboard", "/c/grace"]) {
    assert.deepEqual(decide("app.faithsouls.com", path), { action: "none" }, path);
  }
  assert.deepEqual(decide("app.faithsouls.com", "/marketing/faq"), {
    action: "redirect",
    location: "https://faithsouls.com/faq",
  });
});

function decideShared(hostname: string, pathname: string, hasSession: boolean, nodeEnv = "development") {
  return marketingHostDecision({ hostname, pathname, search: "", appOrigin: APP, nodeEnv, hasSession });
}

test("localhost serves marketing at clean root URLs for signed-out visitors", () => {
  assert.deepEqual(decideShared("localhost:3000", "/", false), { action: "rewrite", pathname: "/marketing" });
  for (const path of ["/features", "/pricing", "/about", "/contact", "/faq"]) {
    assert.deepEqual(decideShared("localhost", path, false), {
      action: "rewrite",
      pathname: `/marketing${path}`,
    });
  }
});

test("POST and other mutations on marketing paths are never rewritten", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.deepEqual(
      marketingHostDecision({
        hostname: "localhost",
        pathname: "/",
        search: "",
        appOrigin: APP,
        nodeEnv: "development",
        hasSession: false,
        method,
      }),
      { action: "none" },
      `localhost ${method} /`
    );
    assert.deepEqual(
      marketingHostDecision({
        hostname: "faithsouls.com",
        pathname: "/",
        search: "",
        appOrigin: APP,
        nodeEnv: "production",
        method,
      }),
      { action: "none" },
      `apex ${method} /`
    );
  }
  assert.deepEqual(
    marketingHostDecision({
      hostname: "localhost",
      pathname: "/",
      search: "",
      appOrigin: APP,
      nodeEnv: "development",
      hasSession: false,
      method: "HEAD",
    }),
    { action: "rewrite", pathname: "/marketing" }
  );
});

test("signed-in visitors on shared hosts keep application pages that share a path", () => {
  for (const path of ["/", "/pricing", "/about", "/contact"]) {
    assert.deepEqual(decideShared("localhost", path, true), { action: "none" }, path);
  }
  assert.deepEqual(decideShared("localhost", "/features", true), {
    action: "rewrite",
    pathname: "/marketing/features",
  });
});

test("shared hosts never redirect application paths, so there are no loops", () => {
  for (const path of ["/signin", "/signup", "/dashboard", "/onboarding", "/api/webhooks/razorpay", "/c/grace"]) {
    assert.deepEqual(decideShared("localhost", path, false), { action: "none" }, path);
  }
});

test("internal /marketing URLs redirect to clean public URLs on every platform host", () => {
  assert.deepEqual(decideShared("localhost", "/marketing", false), { action: "redirect", location: "/" });
  assert.deepEqual(decideShared("koinia-git-x.vercel.app", "/marketing/pricing", false, "production"), {
    action: "redirect",
    location: "/pricing",
  });
  assert.deepEqual(decide("faithconnecthub.com", "/marketing/about"), {
    action: "redirect",
    location: "https://faithsouls.com/about",
  });
});

test("stale Clerk cookies on localhost do not hide the marketing homepage", async () => {
  const hasSession = await resolveSharedHostSession({
    hostname: "localhost:3000",
    hasSessionCookie: true,
    verify: async () => null,
    nodeEnv: "development",
  });
  assert.equal(hasSession, false);
  for (const path of ["/", "/features", "/pricing", "/about", "/contact", "/faq"]) {
    assert.equal(decideShared("localhost", path, hasSession).action, "rewrite", path);
  }
});

test("verified signed-in users on localhost keep application routing", async () => {
  const hasSession = await resolveSharedHostSession({
    hostname: "localhost",
    hasSessionCookie: true,
    verify: async () => "user_123",
    nodeEnv: "development",
  });
  assert.equal(hasSession, true);
  for (const path of ["/", "/pricing", "/about", "/contact", "/dashboard", "/signin", "/settings/billing"]) {
    assert.deepEqual(decideShared("localhost", path, hasSession), { action: "none" }, path);
  }
});

test("session verification is skipped without a cookie or off shared hosts", async () => {
  let calls = 0;
  const verify = async () => {
    calls += 1;
    return "user_123";
  };
  assert.equal(await resolveSharedHostSession({ hostname: "localhost", hasSessionCookie: false, verify, nodeEnv: "development" }), false);
  for (const hostname of ["faithsouls.com", "www.faithsouls.com", "app.faithsouls.com", "gracechurch.org"]) {
    assert.equal(await resolveSharedHostSession({ hostname, hasSessionCookie: true, verify, nodeEnv: "production" }), false);
  }
  assert.equal(calls, 0);
});

test("localhost is only a shared host in development", () => {
  assert.deepEqual(decideShared("localhost", "/", false, "production"), { action: "none" });
});

test("church custom domains are never treated as marketing hosts", () => {
  assert.deepEqual(decide("gracechurch.org", "/"), { action: "none" });
  assert.deepEqual(decide("gracechurch.faithsouls.com", "/pricing"), { action: "none" });
  assert.equal(isMarketingApexHost("gracechurch.faithsouls.com"), false);
});

test("faithsouls.test acts as the apex only in development", () => {
  assert.equal(isMarketingApexHost("faithsouls.test", "development"), true);
  assert.equal(isMarketingApexHost("faithsouls.test", "production"), false);
  assert.equal(isMarketingApexHost("faithsouls.com:443", "production"), true);
});

test("internal path detection is prefix-exact", () => {
  assert.equal(isMarketingInternalPath("/marketing"), true);
  assert.equal(isMarketingInternalPath("/marketing/faq"), true);
  assert.equal(isMarketingInternalPath("/marketingx"), false);
});
