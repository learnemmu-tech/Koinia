import assert from "node:assert/strict";
import test from "node:test";

const { redactDashboardMetadata } = await import(
  "../src/lib/security/dashboard-redact.ts"
);

test("dashboard metadata redacts secrets and church-admin billing details", () => {
  const church = redactDashboardMetadata({
    audience: "church_admin",
    eventType: "subscription.activated",
    metadata: {
      planId: "starter",
      amountMinor: 9900,
      razorpayPaymentId: "pay_secret",
      note: "activated",
    },
  });
  assert.equal("amountMinor" in church, false);
  assert.equal("razorpayPaymentId" in church, false);
  assert.equal("planId" in church, false);
  assert.equal(church.note, "activated");

  const donation = redactDashboardMetadata({
    audience: "church_admin",
    eventType: "donation.verified",
    metadata: {
      donorEmail: "donor@example.test",
      accountNumber: "123456789012",
      upiId: "church@upi",
      token: "secret-token",
    },
  });
  assert.equal("donorEmail" in donation, false);
  assert.equal(String(donation.accountNumber).includes("123456789012"), false);
  assert.equal(String(donation.upiId).includes("church@upi"), false);
  assert.equal(donation.token, "[redacted]");
});
