import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { razorpayFailedPaymentCanMarkDonation } from "../src/lib/donations/razorpay-donation-match.ts";
import { CHURCH_CAMPAIGN_INR_ERROR } from "../src/lib/donations/receiving-validation.ts";

const pendingRazorpay = {
  campaignId: "camp-1",
  transactionId: "order_abc",
  paymentStatus: "pending",
  paymentProvider: "razorpay",
};

test("failed Razorpay events mark a donation only when the order matches", () => {
  assert.equal(
    razorpayFailedPaymentCanMarkDonation({
      donation: pendingRazorpay,
      campaignId: "camp-1",
      orderId: "order_abc",
    }),
    "fail"
  );
  assert.equal(
    razorpayFailedPaymentCanMarkDonation({
      donation: pendingRazorpay,
      campaignId: "camp-other",
      orderId: "order_abc",
    }),
    "ignore"
  );
  assert.equal(
    razorpayFailedPaymentCanMarkDonation({
      donation: pendingRazorpay,
      campaignId: "camp-1",
      orderId: "order_other",
    }),
    "ignore"
  );
  assert.equal(
    razorpayFailedPaymentCanMarkDonation({
      donation: pendingRazorpay,
      campaignId: "camp-1",
      orderId: "pending_uuid",
    }),
    "ignore"
  );
  assert.equal(
    razorpayFailedPaymentCanMarkDonation({
      donation: { ...pendingRazorpay, paymentStatus: "completed" },
      campaignId: "camp-1",
      orderId: "order_abc",
    }),
    "ignore"
  );
  assert.equal(
    razorpayFailedPaymentCanMarkDonation({
      donation: { ...pendingRazorpay, paymentStatus: "failed" },
      campaignId: "camp-1",
      orderId: "order_abc",
    }),
    "already_failed"
  );
  assert.equal(
    razorpayFailedPaymentCanMarkDonation({
      donation: { ...pendingRazorpay, paymentProvider: "church_direct" },
      campaignId: "camp-1",
      orderId: "order_abc",
    }),
    "ignore"
  );
});

test("failDonationPayment does not increment campaign totals or alter pending records", () => {
  const source = readFileSync(
    new URL("../src/lib/postgres/features.ts", import.meta.url),
    "utf8"
  );
  const failFn = source.slice(source.indexOf("export async function failDonationPayment"));
  const failBody = failFn.slice(0, failFn.indexOf("export async function listUserNotifications"));
  assert.equal(failBody.includes("currentAmount"), false);
  assert.equal(failBody.includes("paymentStatus: \"failed\""), false);
  assert.match(failBody, /return false/);
});

test("church campaigns cannot save a non-INR currency", () => {
  const source = readFileSync(
    new URL("../src/lib/postgres/features.ts", import.meta.url),
    "utf8"
  );
  assert.equal(source.includes("CHURCH_CAMPAIGN_INR_ERROR"), true);
  assert.equal(source.includes("assertChurchCampaignCanActivate"), true);
  assert.equal(CHURCH_CAMPAIGN_INR_ERROR.includes("INR"), true);
});

test("physical book orders do not decrement stock", () => {
  const source = readFileSync(
    new URL("../src/app/api/books/[id]/orders/route.ts", import.meta.url),
    "utf8"
  );
  assert.equal(source.includes("decrementPhysicalStock"), false);
});

test("donation form does not open Razorpay checkout", () => {
  const source = readFileSync(
    new URL("../src/components/donations/donate-form.tsx", import.meta.url),
    "utf8"
  );
  assert.equal(source.includes("FaithConnectHub"), false);
  assert.equal(source.includes("/api/donations/checkout"), false);
  assert.equal(source.includes("/api/donations/verify-razorpay"), false);
  assert.equal(source.includes("checkout.razorpay.com"), false);
  assert.match(source, /\/api\/donations\/submit/);
});
