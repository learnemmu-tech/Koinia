import assert from "node:assert/strict";
import test from "node:test";

test("the @/ alias resolves extensionless TypeScript modules under src", async () => {
  const billing = await import("@/lib/subscription/billing-eligibility");
  assert.equal(typeof billing.chargeConfirmsPaidAccess, "function");
});

test("the @/ alias resolves explicit .ts imports", async () => {
  const trial = await import("@/lib/subscription/trial.ts");
  assert.equal(typeof trial.hasActivePaidEntitlement, "function");
});

test("the @/ alias resolves directory index modules", async () => {
  const schema = await import("@/db/schema");
  assert.equal(typeof schema.subscriptions, "object");
});

test("server-only is stubbed for the Node test loader", async () => {
  const loaded = await import("server-only");
  assert.equal(typeof loaded, "object");
});

test("extensionless package imports resolve to JavaScript entry files", async () => {
  const navigation = await import("next/navigation");
  const server = await import("next/server");
  assert.equal(typeof navigation.redirect, "function");
  assert.equal(typeof server.NextResponse, "function");
});

test("the @/ alias resolves and loads TSX modules", async () => {
  const email = await import("@/emails/templates/subscription-payment-email");
  assert.equal(typeof email.SubscriptionPaymentEmail, "function");
});

test("TypeScript parameter properties load under the Node test runner", async () => {
  const fixture = await import("./fixtures/parameter-property.ts");
  const error = new fixture.ParameterPropertyError("Invalid filename.", 400);
  assert.equal(error.status, 400);
});

test("JSON modules load without an import attribute", async () => {
  const nextPackage = await import("next/package.json");
  assert.equal(nextPackage.default.name, "next");
});

test("relative extensionless imports still resolve to TypeScript files", async () => {
  const helpers = await import("./register-ts-resolve-hooks.mjs");
  assert.equal(typeof helpers, "object");
  const trial = await import("../src/lib/subscription/trial");
  assert.equal(typeof trial.getTrialEndDate, "function");
});
