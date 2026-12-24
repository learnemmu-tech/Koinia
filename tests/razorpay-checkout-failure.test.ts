import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { chargeConfirmsPaidAccess } from "../src/lib/subscription/billing-eligibility.ts";
import {
  customerCheckoutFailureMessage,
  isAlreadyCancelledRazorpayError,
  isBankDeclinedPayment,
  unusedCheckoutCancelDecision,
} from "../src/lib/subscription/razorpay-checkout-failure.ts";
import { hasActivePaidEntitlement } from "../src/lib/subscription/trial.ts";

const root = process.cwd();

const bankDecline = {
  code: "GATEWAY_ERROR",
  source: "remitter_bank",
  step: "payment_response",
  reason: "payment_declined",
  description: "Your bank declined the payment.",
};

test("bank-declined payment leaves the subscription inactive", () => {
  assert.equal(isBankDeclinedPayment(bankDecline), true);
  assert.equal(
    chargeConfirmsPaidAccess({
      status: "created",
      currentEnd: null,
      hasPaidCharge: false,
    }),
    false
  );
  const failureRoute = readFileSync(
    join(root, "src", "app", "api", "subscription", "razorpay", "failure", "route.ts"),
    "utf8"
  );
  assert.match(failureRoute, /failSubscriptionCheckoutAttempt/);
  assert.doesNotMatch(failureRoute, /markRazorpayCheckoutAuthorized/);
  assert.doesNotMatch(failureRoute, /applyRazorpaySubscriptionEvent/);
});

test("failed payment does not grant paid-plan access", () => {
  assert.equal(
    hasActivePaidEntitlement({
      planId: "starter",
      status: "incomplete",
      trialStart: null,
      trialEnd: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    }),
    false
  );
  const message = customerCheckoutFailureMessage(bankDecline);
  assert.match(message, /bank declined/i);
  assert.doesNotMatch(message, /sub_/);
  assert.doesNotMatch(message, /pay_/);
  assert.doesNotMatch(message, /GATEWAY_ERROR/);
});

test("already-cancelled Razorpay subscription does not produce a cleanup error", () => {
  assert.equal(
    unusedCheckoutCancelDecision({
      targetSubscriptionId: "sub_unused",
      providerStatus: "cancelled",
    }),
    "already_cancelled"
  );
  assert.equal(
    isAlreadyCancelledRazorpayError(
      "Subscription is not cancellable in cancelled status. (BAD_REQUEST_ERROR) HTTP 400"
    ),
    true
  );
  const server = readFileSync(
    join(root, "src", "lib", "subscription", "razorpay-subscription-server.ts"),
    "utf8"
  );
  assert.match(server, /isAlreadyCancelledRazorpayError/);
  assert.match(server, /fetchRazorpaySubscription\(subscriptionId\)/);
});

test("active subscription is not accidentally cancelled by failure cleanup", () => {
  assert.equal(
    unusedCheckoutCancelDecision({
      localSubscriptionId: "sub_paid",
      targetSubscriptionId: "sub_paid",
      providerStatus: "active",
    }),
    "skip_linked"
  );
  assert.equal(
    unusedCheckoutCancelDecision({
      targetSubscriptionId: "sub_paid",
      providerStatus: "active",
    }),
    "skip_active"
  );
});

test("genuine Razorpay cancellation failures remain observable", () => {
  assert.equal(
    isAlreadyCancelledRazorpayError("Authentication failed (BAD_REQUEST_ERROR) HTTP 401"),
    false
  );
  const server = readFileSync(
    join(root, "src", "lib", "subscription", "razorpay-subscription-server.ts"),
    "utf8"
  );
  assert.match(server, /unused subscription cancel failed/);
});

test("duplicate failure callbacks do not create inconsistent billing state", () => {
  const server = readFileSync(
    join(root, "src", "lib", "subscription", "razorpay-subscription-server.ts"),
    "utf8"
  );
  assert.match(server, /TERMINAL_CHECKOUT_ATTEMPT_STATUSES\.has\(attempt\.status\.toLowerCase\(\)\)/);
  assert.match(server, /return "done" as const/);
  assert.equal(
    unusedCheckoutCancelDecision({
      targetSubscriptionId: "sub_unused",
      providerStatus: "cancelled",
    }),
    "already_cancelled"
  );
});
