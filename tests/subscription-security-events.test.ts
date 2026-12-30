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
  disputeEventTypeFor,
  maskProviderIdentifier,
  refundEventTypeFor,
  SUBSCRIPTION_SECURITY_EVENTS,
} = await import("../src/lib/security/subscription-events.ts");

test("subscription security catalogue covers required checkout and payment events", () => {
  const required = [
    "subscription.checkout.initiated",
    "subscription.checkout.created",
    "subscription.checkout.failed",
    "subscription.checkout.abandoned",
    "subscription.checkout.unknown_outcome",
    "subscription.plan_validation.failed",
    "subscription.amount_validation.failed",
    "subscription.unauthorized_checkout_attempt",
    "subscription.repeated_checkout_attempt",
    "subscription.payment.verification_started",
    "subscription.payment.verification_failed",
    "subscription.payment.verified",
    "subscription.activated",
    "subscription.renewed",
    "subscription.activation.rejected",
    "subscription.entitlement.changed",
    "subscription.payment.failed",
    "subscription.checkout.rate_limited",
    "subscription.repeated_failure_detected",
    "subscription.verification.signature_failed",
    "subscription.verification.unauthorized",
    "subscription.cross_tenant_access_denied",
    "subscription.webhook.signature_failed",
    "subscription.webhook.invalid_payload",
    "subscription.webhook.duplicate_received",
    "subscription.webhook.processing_started",
    "subscription.webhook.processing_failed",
    "subscription.webhook.processed",
    "subscription.webhook.state_mismatch",
    "subscription.refund.created",
    "subscription.refund.processed",
    "subscription.refund.failed",
    "subscription.refund.speed_changed",
    "subscription.dispute.created",
    "subscription.dispute.under_review",
    "subscription.dispute.action_required",
    "subscription.dispute.won",
    "subscription.dispute.lost",
    "subscription.dispute.closed",
    "subscription.chargeback.detected",
    "subscription.entitlement.suspended",
    "subscription.entitlement.restored",
  ];
  const values = new Set(Object.values(SUBSCRIPTION_SECURITY_EVENTS));
  for (const eventType of required) {
    assert.equal(values.has(eventType), true, eventType);
  }
});

test("provider identifiers are masked and refund/dispute events map to the catalogue", () => {
  assert.equal(maskProviderIdentifier("plan_lifecycle_starter_monthly"), "plan••••thly");
  assert.equal(refundEventTypeFor("refund.processed"), "subscription.refund.processed");
  assert.equal(
    disputeEventTypeFor("payment.dispute.lost"),
    "subscription.dispute.lost"
  );
  assert.equal(refundEventTypeFor("payment.captured"), null);
});
