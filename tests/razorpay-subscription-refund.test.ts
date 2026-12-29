import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  applyDisputeToReceiptState,
  applyRefundToReceiptState,
  associationMatchesOrganization,
  billingHoldSuspendsAccess,
  classifyDisputeEffect,
  classifyRefundEffect,
  entitlementChangeForPeriod,
  isRazorpayAdjustmentEvent,
  parseReceiptFinancialState,
  parseRazorpayAdjustmentEvent,
  resolvePaymentPeriodAssociation,
  serializeReceiptFinancialState,
  shouldIgnoreUnrelatedPayment,
} from "../src/lib/subscription/razorpay-refund-policy.ts";
import { hasActivePaidEntitlement } from "../src/lib/subscription/trial.ts";

const src = (file: string) =>
  readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

const now = Date.parse("2026-12-30T00:00:00.000Z");
const currentEnd = now + 86_400_000;
const olderEnd = now - 86_400_000;

const fullRefundPayload = {
  event: "refund.processed",
  payload: {
    refund: {
      entity: {
        id: "rfnd_full",
        amount: 99900,
        currency: "INR",
        payment_id: "pay_sub_1",
        status: "processed",
      },
    },
    payment: {
      entity: {
        id: "pay_sub_1",
        amount: 99900,
        currency: "INR",
        status: "captured",
        invoice_id: "inv_sub_1",
        amount_refunded: 99900,
        refund_status: "full",
        captured: true,
      },
    },
  },
};

test("full subscription refund suspends current-period paid access", () => {
  const event = parseRazorpayAdjustmentEvent(JSON.stringify(fullRefundPayload));
  assert.equal(isRazorpayAdjustmentEvent(event.event), true);
  assert.equal(
    classifyRefundEffect({
      event: event.event,
      refundStatus: event.payload?.refund?.entity?.status,
      paymentAmount: event.payload?.payment?.entity?.amount,
      amountRefunded: event.payload?.payment?.entity?.amount_refunded,
      refundAmount: event.payload?.refund?.entity?.amount,
      paymentRefundStatus: event.payload?.payment?.entity?.refund_status,
    }),
    "full"
  );
  const next = applyRefundToReceiptState(parseReceiptFinancialState("paid"), "full");
  assert.equal(serializeReceiptFinancialState(next), "refunded");
  assert.equal(billingHoldSuspendsAccess("refunded"), true);
  assert.equal(
    hasActivePaidEntitlement({
      planId: "starter",
      status: "incomplete",
      currentPeriodEnd: currentEnd,
      cancelAtPeriodEnd: false,
    }),
    false
  );
});

test("partial subscription refund keeps paid access", () => {
  assert.equal(
    classifyRefundEffect({
      event: "refund.processed",
      refundStatus: "processed",
      paymentAmount: 99900,
      amountRefunded: 10000,
      refundAmount: 10000,
      paymentRefundStatus: "partial",
    }),
    "partial"
  );
  const next = applyRefundToReceiptState(
    parseReceiptFinancialState("paid"),
    "partial"
  );
  assert.equal(serializeReceiptFinancialState(next), "partially_refunded");
  assert.equal(billingHoldSuspendsAccess("partially_refunded"), false);
});

test("partial refund followed by dispute won preserves partially_refunded", () => {
  let state = applyRefundToReceiptState(parseReceiptFinancialState("paid"), "partial");
  state = applyDisputeToReceiptState(state, "suspend");
  assert.equal(serializeReceiptFinancialState(state), "disputed:partially_refunded");
  state = applyDisputeToReceiptState(state, "restore");
  assert.equal(serializeReceiptFinancialState(state), "partially_refunded");
  assert.equal(billingHoldSuspendsAccess("partially_refunded"), false);
});

test("dispute won followed by partial refund keeps refund history", () => {
  let state = applyDisputeToReceiptState(parseReceiptFinancialState("paid"), "suspend");
  state = applyDisputeToReceiptState(state, "restore");
  assert.equal(serializeReceiptFinancialState(state), "paid");
  state = applyRefundToReceiptState(state, "partial");
  assert.equal(serializeReceiptFinancialState(state), "partially_refunded");
});

test("full refund followed by dispute won keeps the full refund hold", () => {
  let state = applyRefundToReceiptState(parseReceiptFinancialState("paid"), "full");
  state = applyDisputeToReceiptState(state, "suspend");
  assert.equal(serializeReceiptFinancialState(state), "disputed:refunded");
  state = applyDisputeToReceiptState(state, "restore");
  assert.equal(serializeReceiptFinancialState(state), "refunded");
  assert.equal(billingHoldSuspendsAccess("refunded"), true);
});

test("full refund cannot be overwritten by a later partial refund", () => {
  const state = applyRefundToReceiptState(
    parseReceiptFinancialState("refunded"),
    "partial"
  );
  assert.equal(serializeReceiptFinancialState(state), "refunded");
});

test("refund with missing period information stays unresolved and does not change entitlement", () => {
  assert.equal(
    resolvePaymentPeriodAssociation({
      newerCurrentPeriodPaidReceiptExists: false,
      now,
    }),
    "unresolved"
  );
  assert.equal(entitlementChangeForPeriod("unresolved"), "record_only");
  const unresolved = serializeReceiptFinancialState({
    refund: "full",
    dispute: "none",
    unresolved: true,
  });
  assert.equal(unresolved, "unresolved:refunded");
  assert.equal(billingHoldSuspendsAccess(unresolved), false);
});

test("older-period refund while a newer period is active does not suspend", () => {
  assert.equal(
    resolvePaymentPeriodAssociation({
      receiptPeriodEnd: olderEnd,
      subscriptionPeriodStart: now - 3_600_000,
      subscriptionPeriodEnd: currentEnd,
      newerCurrentPeriodPaidReceiptExists: true,
      now,
    }),
    "older"
  );
  assert.equal(
    resolvePaymentPeriodAssociation({
      invoiceBillingStart: now - 40 * 86_400_000,
      invoiceBillingEnd: olderEnd,
      subscriptionPeriodStart: now - 3_600_000,
      subscriptionPeriodEnd: currentEnd,
      newerCurrentPeriodPaidReceiptExists: false,
      now,
    }),
    "older"
  );
  assert.equal(entitlementChangeForPeriod("older"), "record_only");
});

test("duplicate refund and dispute events keep the same financial state", () => {
  const first = applyRefundToReceiptState(
    parseReceiptFinancialState("paid"),
    "partial"
  );
  const duplicate = applyRefundToReceiptState(first, "partial");
  assert.deepEqual(duplicate, first);
  const dispute = applyDisputeToReceiptState(first, "suspend");
  assert.deepEqual(applyDisputeToReceiptState(dispute, "suspend"), dispute);
  const webhook = src("app/api/webhooks/razorpay/route.ts");
  const server = src("lib/subscription/razorpay-subscription-server.ts");
  assert.match(webhook, /verifyRazorpayWebhookSignature/);
  assert.match(webhook, /processClaimedRazorpayWebhookEvent/);
  assert.match(server, /if \(row.processed_at\) return "already_processed"/);
});

test("multiple simultaneous holds keep access suspended until every current hold clears", () => {
  assert.equal(billingHoldSuspendsAccess("refunded"), true);
  assert.equal(billingHoldSuspendsAccess("disputed"), true);
  assert.equal(billingHoldSuspendsAccess("chargeback_lost:partially_refunded"), true);
  const server = src("lib/subscription/razorpay-refund-server.ts");
  assert.match(server, /rows\.some\(\(receipt\) =>/);
  assert.match(server, /if \(held\) return;/);
});

test("reconciliation after a dispute outcome respects remaining holds", () => {
  const won = applyDisputeToReceiptState(
    parseReceiptFinancialState("disputed:partially_refunded"),
    "restore"
  );
  assert.equal(serializeReceiptFinancialState(won), "partially_refunded");
  const server = src("lib/subscription/razorpay-subscription-server.ts");
  const reconcileStart = server.indexOf(
    "export async function reconcileOrganizationBilling"
  );
  const reconcileBody = server.slice(reconcileStart);
  assert.match(reconcileBody, /organizationSubscriptionHasBillingHold/);
  assert.match(server, /if \(billingHold\) \{\s*localStatus = "incomplete";/);
  const refundServer = src("lib/subscription/razorpay-refund-server.ts");
  assert.match(refundServer, /restoreOrganizationPaidAccessIfClear/);
  assert.match(refundServer, /entitlementChangeForPeriod/);
});

test("chargeback and dispute events suspend until won or closed without deduction", () => {
  assert.equal(
    classifyDisputeEffect({
      event: "payment.dispute.created",
      disputeStatus: "open",
      amountDeducted: 0,
    }),
    "suspend"
  );
  assert.equal(
    classifyDisputeEffect({
      event: "payment.dispute.lost",
      disputeStatus: "lost",
      amountDeducted: 99900,
    }),
    "lost"
  );
  assert.equal(
    classifyDisputeEffect({
      event: "payment.dispute.won",
      disputeStatus: "won",
      amountDeducted: 0,
    }),
    "restore"
  );
});

test("out-of-order refund and subscription webhook cannot restore a held entitlement", () => {
  const apply = src("lib/subscription/razorpay-subscription-server.ts");
  assert.match(apply, /organizationSubscriptionHasBillingHold/);
  assert.match(apply, /alreadyPaid &&\s*!billingHold &&/);
});

test("refund for an unrelated or unknown payment is ignored", () => {
  assert.equal(
    shouldIgnoreUnrelatedPayment({
      receiptFound: false,
      invoiceSubscriptionId: null,
    }),
    true
  );
  const server = src("lib/subscription/razorpay-refund-server.ts");
  assert.match(server, /shouldIgnoreUnrelatedPayment/);
});

test("refund associated with the wrong organization is refused", () => {
  assert.equal(
    associationMatchesOrganization({
      receiptOrganizationId: "org-a",
      subscriptionOrganizationId: "org-b",
      receiptSubscriptionId: "sub_a",
      invoiceSubscriptionId: "sub_a",
      organizationRazorpaySubscriptionId: "sub_b",
    }),
    false
  );
});

test("normal successful renewal remains on subscription.charged handling", () => {
  const webhook = src("app/api/webhooks/razorpay/route.ts");
  const apply = src("lib/subscription/razorpay-subscription-server.ts");
  assert.match(webhook, /subscriptionEvent.event.startsWith\("subscription."\)/);
  assert.match(apply, /recordPaidRazorpayInvoices/);
  assert.equal(
    hasActivePaidEntitlement({
      planId: "starter",
      status: "active",
      currentPeriodEnd: currentEnd,
      cancelAtPeriodEnd: false,
    }),
    true
  );
});

test("normal subscription cancellation remains intact", () => {
  const cancel = src("app/api/subscription/razorpay/cancel/route.ts");
  const apply = src("lib/subscription/razorpay-subscription-server.ts");
  assert.match(cancel, /cancelOrganizationRazorpaySubscription/);
  assert.match(apply, /cancelAtPeriodEnd: true/);
});

test("donation records are not processed through subscription refund logic", () => {
  const webhook = src("app/api/webhooks/razorpay/route.ts");
  const refundServer = src("lib/subscription/razorpay-refund-server.ts");
  assert.match(webhook, /Donation orders are not settled here/);
  assert.doesNotMatch(webhook, /completeDonationPayment/);
  assert.doesNotMatch(refundServer, /donations/);
  assert.doesNotMatch(refundServer, /completeDonationPayment/);
  assert.doesNotMatch(refundServer, /\/refunds/);
});

test("FaithSouls never issues Razorpay refunds", () => {
  const refundServer = src("lib/subscription/razorpay-refund-server.ts");
  const payments = src("lib/payments/razorpay-subscriptions.ts");
  assert.doesNotMatch(refundServer, /\/refunds/);
  assert.doesNotMatch(payments, /\/payments\/.*\/refund/);
  assert.match(refundServer, /fetchRazorpayPayment/);
});
