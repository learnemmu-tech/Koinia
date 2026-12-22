import assert from "node:assert/strict";
import test from "node:test";

import {
  canonicalAppOrigin,
  isMarketingApexHost,
  isMarketingInternalPath,
  isSharedMarketingHost,
  marketingHostDecision,
  resolveSharedHostSession,
} from "../src/lib/marketing/host-routing.ts";

const APP = "https://www.faithsouls.com";

function decide(hostname: string, pathname: string, search = "", nodeEnv = "production") {
  return marketingHostDecision({ hostname, pathname, search, appOrigin: APP, nodeEnv });
}

test("canonical app origin never returns the retired app subdomain", () => {
  assert.equal(canonicalAppOrigin(""), "https://www.faithsouls.com");
  assert.equal(canonicalAppOrigin("https://app.faithsouls.com"), "https://www.faithsouls.com");
  assert.equal(canonicalAppOrigin("https://app.faithsouls.com/"), "https://www.faithsouls.com");
  assert.equal(canonicalAppOrigin("https://www.faithsouls.com/"), "https://www.faithsouls.com");
  assert.equal(canonicalAppOrigin("http://localhost:3000"), "http://localhost:3000");
});

test("production apex redirects to www, preserving path and query", () => {
  assert.deepEqual(decide("faithsouls.com", "/", "?ref=x"), {
    action: "redirect",
    location: "https://www.faithsouls.com/?ref=x",
  });
  for (const path of ["/features", "/pricing", "/signin", "/signup", "/dashboard", "/onboarding"]) {
    assert.deepEqual(decide("faithsouls.com", path), {
      action: "redirect",
      location: `https://www.faithsouls.com${path}`,
    });
  }
  assert.deepEqual(decide("faithsouls.com", "/signin", "?callbackUrl=/dashboard"), {
    action: "redirect",
    location: "https://www.faithsouls.com/signin?callbackUrl=/dashboard",
  });
  assert.deepEqual(decide("faithsouls.com", "/dashboard/billing", "?tab=plans"), {
    action: "redirect",
    location: "https://www.faithsouls.com/dashboard/billing?tab=plans",
  });
});

test("apex passes through API, webhooks, Next internals, and SEO files", () => {
  for (const path of [
    "/api/webhooks/razorpay",
    "/api/webhooks/stripe",
    "/api/contact",
    "/api/og",
    "/trpc/example",
    "/_next/static/chunk.js",
    "/robots.txt",
    "/sitemap.xml",
    "/manifest.webmanifest",
  ]) {
    assert.deepEqual(decide("faithsouls.com", path), { action: "none" }, path);
  }
});

test("www serves marketing at clean root URLs for signed-out visitors", () => {
  assert.deepEqual(decide("www.faithsouls.com", "/"), { action: "rewrite", pathname: "/marketing" });
  for (const path of ["/features", "/pricing", "/about", "/contact", "/faq"]) {
    assert.deepEqual(decide("www.faithsouls.com", path), {
      action: "rewrite",
      pathname: `/marketing${path}`,
    });
  }
  assert.deepEqual(decide("www.faithsouls.com", "/pricing/"), {
    action: "rewrite",
    pathname: "/marketing/pricing",
  });
});

test("www keeps sign-in, sign-up, dashboard, and APIs on the same host", () => {
  for (const path of [
    "/signin",
    "/signup",
    "/onboarding",
    "/dashboard",
    "/dashboard/billing",
    "/auth/continue",
    "/sso-callback",
    "/forgot-password",
    "/api/webhooks/razorpay",
    "/trpc/example",
    "/c/grace",
  ]) {
    assert.deepEqual(decide("www.faithsouls.com", path, "?tab=plans"), { action: "none" }, path);
  }
});

test("www never exposes the internal /marketing prefix", () => {
  assert.deepEqual(decide("www.faithsouls.com", "/marketing/pricing", "?a=1"), {
    action: "redirect",
    location: "/pricing?a=1",
  });
  assert.deepEqual(decide("www.faithsouls.com", "/marketing"), { action: "redirect", location: "/" });
});

test("retired app host redirects pages to www and leaves APIs in place", () => {
  assert.deepEqual(decide("app.faithsouls.com", "/signin", "?callbackUrl=/dashboard"), {
    action: "redirect",
    location: "https://www.faithsouls.com/signin?callbackUrl=/dashboard",
  });
  assert.deepEqual(decide("app.faithsouls.com", "/dashboard/billing", "?tab=plans"), {
    action: "redirect",
    location: "https://www.faithsouls.com/dashboard/billing?tab=plans",
  });
  assert.deepEqual(decide("app.faithsouls.com", "/sso-callback", "?code=abc"), {
    action: "redirect",
    location: "https://www.faithsouls.com/sso-callback?code=abc",
  });
  for (const path of ["/", "/pricing", "/signup", "/dashboard", "/c/grace"]) {
    assert.deepEqual(decide("app.faithsouls.com", path), {
      action: "redirect",
      location: `https://www.faithsouls.com${path}`,
    });
  }
  assert.deepEqual(decide("app.faithsouls.com", "/api/webhooks/razorpay"), { action: "none" });
  assert.deepEqual(decide("app.faithsouls.com", "/trpc/example"), { action: "none" });
  assert.deepEqual(decide("app.faithsouls.com", "/_next/static/chunk.js"), { action: "none" });
  assert.deepEqual(decide("app.faithsouls.com", "/marketing/faq"), {
    action: "redirect",
    location: "https://www.faithsouls.com/marketing/faq",
  });
  assert.deepEqual(decide("www.faithsouls.com", "/marketing/faq"), {
    action: "redirect",
    location: "/faq",
  });
});

test("www never redirects back to the apex or the retired app host", () => {
  assert.deepEqual(decide("www.faithsouls.com", "/"), { action: "rewrite", pathname: "/marketing" });
  assert.deepEqual(decide("www.faithsouls.com", "/pricing", "?ref=x"), {
    action: "rewrite",
    pathname: "/marketing/pricing",
  });
  assert.deepEqual(decide("www.faithsouls.com", "/api/webhooks/razorpay"), { action: "none" });
  assert.deepEqual(decide("www.faithsouls.com", "/signin"), { action: "none" });
  for (const path of ["/", "/pricing", "/signin", "/signup", "/dashboard", "/onboarding"]) {
    const decision = decide("www.faithsouls.com", path, "?ref=x");
    if (decision.action === "redirect") {
      assert.equal(decision.location.includes("://faithsouls.com"), false, path);
      assert.equal(decision.location.includes("app.faithsouls.com"), false, path);
    }
  }
});

test("www never redirects page requests away, even if the configured app origin is apex or empty", () => {
  for (const appOrigin of ["https://faithsouls.com", "https://www.faithsouls.com/", "https://app.faithsouls.com", ""]) {
    for (const path of ["/", "/signin", "/dashboard"]) {
      const decision = marketingHostDecision({
        hostname: "www.faithsouls.com",
        pathname: path,
        search: "",
        appOrigin,
        nodeEnv: "production",
      });
      assert.notEqual(decision.action, "redirect", `${path} with ${appOrigin}`);
    }
  }
});

test("canonical host redirects do not loop", () => {
  const apex = decide("faithsouls.com", "/signin");
  assert.equal(apex.action, "redirect");
  if (apex.action === "redirect") {
    assert.equal(apex.location.startsWith("https://www.faithsouls.com/"), true);
  }
  assert.deepEqual(decide("www.faithsouls.com", "/signin"), { action: "none" });
  const retired = decide("app.faithsouls.com", "/dashboard");
  assert.equal(retired.action, "redirect");
  if (retired.action === "redirect") {
    assert.equal(retired.location.startsWith("https://www.faithsouls.com/"), true);
  }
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
        hostname: "www.faithsouls.com",
        pathname: "/",
        search: "",
        appOrigin: APP,
        nodeEnv: "production",
        method,
      }),
      { action: "none" },
      `www ${method} /`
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
    assert.deepEqual(
      marketingHostDecision({
        hostname: "www.faithsouls.com",
        pathname: path,
        search: "",
        appOrigin: APP,
        nodeEnv: "production",
        hasSession: true,
      }),
      { action: "none" },
      path
    );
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
    location: "https://www.faithsouls.com/about",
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

test("session verification runs on www and is skipped off shared hosts", async () => {
  let calls = 0;
  const verify = async () => {
    calls += 1;
    return "user_123";
  };
  assert.equal(await resolveSharedHostSession({ hostname: "localhost", hasSessionCookie: false, verify, nodeEnv: "development" }), false);
  assert.equal(
    await resolveSharedHostSession({
      hostname: "www.faithsouls.com",
      hasSessionCookie: true,
      verify,
      nodeEnv: "production",
    }),
    true
  );
  assert.equal(calls, 1);
  for (const hostname of ["faithsouls.com", "app.faithsouls.com", "gracechurch.org"]) {
    assert.equal(await resolveSharedHostSession({ hostname, hasSessionCookie: true, verify, nodeEnv: "production" }), false);
  }
  assert.equal(calls, 1);
});

test("www is a shared host in every environment", () => {
  assert.equal(isSharedMarketingHost("www.faithsouls.com", "production"), true);
  assert.equal(isSharedMarketingHost("www.faithsouls.com", "development"), true);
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
  assert.deepEqual(decide("faithsouls.test", "/", "", "development"), {
    action: "rewrite",
    pathname: "/marketing",
  });
  assert.deepEqual(decide("faithsouls.test", "/signin", "", "development"), { action: "none" });
  assert.deepEqual(decide("faithsouls.test", "/", "", "production"), { action: "none" });
});

test("internal path detection is prefix-exact", () => {
  assert.equal(isMarketingInternalPath("/marketing"), true);
  assert.equal(isMarketingInternalPath("/marketing/faq"), true);
  assert.equal(isMarketingInternalPath("/marketingx"), false);
});
