import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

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

const {
  audiencesForSecurityEvent,
  isNotificationExcludedEvent,
  nextOutboxBackoffMs,
  sanitizeOutboxError,
} = await import("../src/lib/security/notification-policy.ts");
const {
  buildSecurityNotificationContent,
  contentContainsSensitiveBillingDetail,
} = await import("../src/lib/security/notification-content.ts");

test("notification policy excludes routine and recursive events", () => {
  assert.equal(isNotificationExcludedEvent("subscription.checkout.initiated"), true);
  assert.equal(isNotificationExcludedEvent("audit.notification.dead_letter"), true);
  assert.deepEqual(
    audiencesForSecurityEvent({
      eventType: "subscription.checkout.initiated",
      severity: "routine",
      organizationId: "org",
    }),
    []
  );
});

test("church, billing, and super admin audiences follow the explicit policy", () => {
  assert.deepEqual(
    audiencesForSecurityEvent({
      eventType: "donation.verified",
      severity: "important",
      churchId: "church",
      organizationId: "org",
    }),
    ["church_admin"]
  );
  assert.equal(
    audiencesForSecurityEvent({
      eventType: "subscription.activated",
      severity: "important",
      organizationId: "org",
    }).includes("billing_admin"),
    true
  );
  assert.equal(
    audiencesForSecurityEvent({
      eventType: "subscription.checkout.unknown_outcome",
      severity: "high",
      organizationId: "org",
    }).includes("super_admin"),
    true
  );
  assert.equal(
    audiencesForSecurityEvent({
      eventType: "subscription.checkout.created",
      severity: "important",
      organizationId: "org",
    }).includes("super_admin"),
    false
  );
  assert.equal(
    audiencesForSecurityEvent({
      eventType: "authentication.signup",
      severity: "high",
    }).includes("super_admin"),
    true
  );
  assert.equal(
    audiencesForSecurityEvent({
      eventType: "authentication.signup",
      severity: "important",
    }).includes("super_admin"),
    false
  );
});

test("church admin subscription content omits billing details", () => {
  const content = buildSecurityNotificationContent({
    eventType: "subscription.activated",
    audience: "church_admin",
    organizationName: "Grace Org",
    occurredAt: new Date("2026-12-30T00:00:00.000Z"),
    severity: "important",
  });
  assert.equal(content.actionPath, "/dashboard");
  assert.equal(contentContainsSensitiveBillingDetail(content), false);
  assert.equal(JSON.stringify(content).includes("amount"), false);
});

test("outbox backoff is bounded and errors are sanitized", () => {
  assert.equal(nextOutboxBackoffMs(1), 30_000);
  assert.equal(nextOutboxBackoffMs(2), 60_000);
  assert.equal(nextOutboxBackoffMs(20) <= 60 * 60 * 1000, true);
  assert.equal(
    sanitizeOutboxError("failed for admin@example.test").includes("admin@example.test"),
    false
  );
});
