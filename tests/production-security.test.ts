import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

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

async function closePool() {
  try {
    const { getPool } = await import("../src/db/index.ts");
    await getPool().end().catch(() => undefined);
  } catch {
    // Pool may not have opened.
  }
}

import { mayLikeContent } from "../src/lib/security/like-access.ts";
import {
  evaluateRedirectTarget,
  evaluateRemoteFetchUrl,
} from "../src/lib/security/remote-fetch-policy.ts";
import { webhookDeliveryAction } from "../src/lib/security/webhook-delivery.ts";

const root = join(import.meta.dirname, "..");

test("remote fetch policy rejects SSRF targets and allows the site host", () => {
  const allowed = ["faithconnecthub.com"];
  const denied = [
    "http://127.0.0.1/image.png",
    "https://127.0.0.1/image.png",
    "https://localhost/image.png",
    "https://10.1.2.3/image.png",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/image.png",
    "file:///etc/passwd",
    "https://evil.example/image.png",
  ];
  for (const url of denied) {
    assert.equal(evaluateRemoteFetchUrl(url, allowed).ok, false, url);
  }
  assert.equal(
    evaluateRemoteFetchUrl("https://faithconnecthub.com/og.png", allowed).ok,
    true
  );
  const current = new URL("https://faithconnecthub.com/og.png");
  assert.equal(
    evaluateRedirectTarget(current, "https://169.254.169.254/", allowed).ok,
    false
  );
  assert.equal(
    evaluateRedirectTarget(current, "http://faithconnecthub.com/og.png", allowed).ok,
    false
  );
});

test("paid entitlement requires an open period end", () => {
  const source = readFileSync(
    join(root, "src", "lib", "subscription", "trial.ts"),
    "utf8"
  );
  assert.match(source, /if \(subscription\.currentPeriodEnd == null\) return false;/);
  assert.match(source, /if \(subscription\.currentPeriodEnd <= now\) return false;/);
  assert.doesNotMatch(source, /currentPeriodEnd == null \|\|/);
});

test("webhook delivery stays retryable until processed", () => {
  assert.equal(webhookDeliveryAction(true, null), "process");
  assert.equal(webhookDeliveryAction(false, null), "process");
  assert.equal(webhookDeliveryAction(false, new Date()), "already_processed");
});

test("likes follow content visibility", () => {
  assert.equal(
    mayLikeContent(
      { exists: true, published: true, membersOnly: false },
      { hasChurchAccess: false, canManageChurch: false }
    ),
    true
  );
  assert.equal(
    mayLikeContent(
      { exists: true, published: false, membersOnly: false },
      { hasChurchAccess: true, canManageChurch: false }
    ),
    false
  );
  assert.equal(
    mayLikeContent(
      { exists: true, published: false, membersOnly: false },
      { hasChurchAccess: false, canManageChurch: true }
    ),
    true
  );
  assert.equal(
    mayLikeContent(
      { exists: true, published: true, membersOnly: true },
      { hasChurchAccess: false, canManageChurch: false }
    ),
    false
  );
  assert.equal(
    mayLikeContent(
      { exists: false, published: true, membersOnly: false },
      { hasChurchAccess: true, canManageChurch: true }
    ),
    false
  );
});

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else if (entry === "route.ts") files.push(path);
  }
  return files;
}

test("mutating API routes declare an auth boundary", () => {
  const markers = [
    "verifyBearerToken",
    "from \"@clerk/nextjs/server\"",
    "requireApiUser",
    "requireBillingAdmin",
    "requirePlatformSuperAdmin",
    "CRON_SECRET",
    "verifyRazorpayWebhookSignature",
    "verifyResendWebhookRequest",
    "PUBLIC_MUTATION",
  ];
  const publicMutations = new Set([
    "src/app/api/church-site/contact/route.ts",
    "src/app/api/contact/route.ts",
    "src/app/api/donations/checkout/route.ts",
    "src/app/api/donations/submit/route.ts",
    "src/app/api/donations/verify-razorpay/route.ts",
    "src/app/api/webhooks/razorpay/route.ts",
    "src/app/api/webhooks/stripe/route.ts",
  ]);
  const missing: string[] = [];
  const undeclaredPublic: string[] = [];
  for (const file of walk(join(root, "src", "app", "api"))) {
    const source = readFileSync(file, "utf8");
    if (!/export async function (POST|PUT|PATCH|DELETE)/.test(source)) continue;
    const relative = file.replace(root, "").replaceAll("\\", "/").replace(/^\//, "");
    if (!markers.some((marker) => source.includes(marker))) {
      missing.push(relative);
    }
    if (source.includes("PUBLIC_MUTATION") && !publicMutations.has(relative)) {
      undeclaredPublic.push(relative);
    }
    if (publicMutations.has(relative) && !source.includes("PUBLIC_MUTATION")) {
      missing.push(relative);
    }
  }
  assert.deepEqual(missing, []);
  assert.deepEqual(undeclaredPublic, []);
});

test("webhook and cron handlers reject missing credentials", async (t) => {
  t.after(closePool);
  process.env.RAZORPAY_WEBHOOK_SECRET = "test-razorpay-webhook-secret";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_stripe_secret";
  process.env.RESEND_WEBHOOK_SECRET = "whsec_dGVzdC1yZXNlbmQtc2VjcmV0";
  process.env.CRON_SECRET = "test-cron-secret";

  const { POST: razorpayPost } = await import("../src/app/api/webhooks/razorpay/route.ts");
  const { POST: stripePost } = await import("../src/app/api/webhooks/stripe/route.ts");
  const { POST: resendPost } = await import("../src/app/api/webhooks/resend/route.ts");
  const { GET: cronObjects } = await import("../src/app/api/cron/stored-objects/route.ts");
  const { GET: cronTrial } = await import("../src/app/api/cron/trial-lifecycle/route.ts");

  const razorpayMissing = await razorpayPost(
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      body: "{}",
    })
  );
  assert.equal(razorpayMissing.status, 400);

  const razorpayInvalid = await razorpayPost(
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      headers: { "x-razorpay-signature": "00" },
      body: "{}",
    })
  );
  assert.equal(razorpayInvalid.status, 400);

  const stripeMissing = await stripePost(
    new Request("http://localhost/api/webhooks/stripe", {
      method: "POST",
      body: "{}",
    })
  );
  assert.equal(stripeMissing.status, 400);

  const resendInvalid = await resendPost(
    new Request("http://localhost/api/webhooks/resend", {
      method: "POST",
      body: "{}",
    })
  );
  assert.equal(resendInvalid.status, 400);

  const cronMissing = await cronObjects(
    new Request("http://localhost/api/cron/stored-objects")
  );
  assert.equal(cronMissing.status, 401);
  const cronWrong = await cronTrial(
    new Request("http://localhost/api/cron/trial-lifecycle", {
      headers: { authorization: "Bearer wrong-secret" },
    })
  );
  assert.equal(cronWrong.status, 401);
});

test("open graph route fetches caller images only from allowlisted hosts", () => {
  const source = readFileSync(join(root, "src", "app", "api", "og", "route.tsx"), "utf8");
  assert.match(source, /searchParams\.get\("image"\)/);
  assert.match(source, /evaluateRemoteFetchUrl/);
  assert.match(source, /redirect: "manual"/);
  assert.match(source, /allowedHosts = \[site\.hostname\]/);
  assert.match(source, /Image redirects are not allowed/);
  const allowed = ["www.faithsouls.com"];
  assert.equal(
    evaluateRemoteFetchUrl("https://www.faithsouls.com/api/storage/file/songs/cover.jpg", allowed)
      .ok,
    true
  );
  assert.equal(
    evaluateRemoteFetchUrl("https://evil.example/cover.jpg", allowed).ok,
    false
  );
  assert.equal(
    evaluateRemoteFetchUrl("http://www.faithsouls.com/cover.jpg", allowed).ok,
    false
  );
  assert.equal(
    evaluateRemoteFetchUrl("https://user:pass@www.faithsouls.com/cover.jpg", allowed).ok,
    false
  );
});

test("subscription webhook processing claims each event under an advisory lock", () => {
  const source = readFileSync(
    join(root, "src", "lib", "subscription", "razorpay-subscription-server.ts"),
    "utf8"
  );
  assert.match(source, /pg_advisory_lock/);
  assert.match(source, /pg_advisory_unlock/);
  assert.match(source, /processedAt/);
  const route = readFileSync(
    join(root, "src", "app", "api", "webhooks", "razorpay", "route.ts"),
    "utf8"
  );
  assert.match(route, /processClaimedRazorpayWebhookEvent/);
  assert.match(route, /verifyRazorpayWebhookSignature/);
});

test("storage upload routes apply the authenticated upload rate limit", () => {
  const start = readFileSync(join(root, "src", "app", "api", "storage", "uploads", "route.ts"), "utf8");
  const complete = readFileSync(
    join(root, "src", "app", "api", "storage", "uploads", "[objectId]", "complete", "route.ts"),
    "utf8"
  );
  assert.match(start, /rateLimitUploadRequest\(decoded\.uid\)/);
  assert.match(complete, /rateLimitUploadRequest\(decoded\.uid\)/);
});

test("private storage file reads fail closed without access metadata", () => {
  const rules = readFileSync(join(root, "src", "lib", "storage", "stored-object-rules.ts"), "utf8");
  const route = readFileSync(
    join(root, "src", "app", "api", "storage", "file", "[...key]", "route.ts"),
    "utf8"
  );
  const access = readFileSync(join(root, "src", "lib", "storage", "file-access.ts"), "utf8");
  assert.match(rules, /if \(!row\) return false;/);
  assert.match(route, /authorizeStorageFileRead/);
  assert.match(access, /canViewShort/);
  assert.match(access, /userCanAccessChurchContent/);
});

test("book uploads validate file signatures", () => {
  const cover = readFileSync(join(root, "src", "app", "api", "books", "[id]", "cover", "route.ts"), "utf8");
  const pdf = readFileSync(join(root, "src", "app", "api", "books", "[id]", "file", "route.ts"), "utf8");
  assert.match(cover, /sniffObjectSignature/);
  assert.match(cover, /imageExtensionMatches/);
  assert.match(pdf, /looksLikePdf/);
  assert.doesNotMatch(pdf, /file\.type === "application\/pdf"/);
});

test("subscription activation fails closed", () => {
  const source = readFileSync(
    join(root, "src", "lib", "subscription", "razorpay-subscription-server.ts"),
    "utf8"
  );
  assert.match(source, /isBillableRazorpaySubscription/);
  assert.doesNotMatch(source, /status: "authenticated"/);
  const verify = readFileSync(
    join(root, "src", "app", "api", "subscription", "razorpay", "verify", "route.ts"),
    "utf8"
  );
  assert.match(verify, /verifyRazorpaySubscriptionSignature/);
  assert.match(verify, /requireBillingAdmin/);
});

test("invitation email is bound to the stored recipient", () => {
  const source = readFileSync(
    join(root, "src", "app", "api", "email", "invitation", "route.ts"),
    "utf8"
  );
  assert.match(source, /invitation\.email/);
  assert.match(source, /recipient cannot be changed/);
});
