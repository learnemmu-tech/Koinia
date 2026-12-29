import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  assertDonationProviderIsNotGateway,
  assertDonationProviderIsNotRazorpay,
  GATEWAY_DONATIONS_DISABLED_MESSAGE,
  gatewayDonationSettlementAllowed,
  isGatewayDonationProvider,
  isRazorpayDonationProvider,
  RAZORPAY_DONATIONS_DISABLED_MESSAGE,
  razorpayDonationSettlementAllowed,
} from "../src/lib/donations/razorpay-donation-policy.ts";

const src = (file: string) =>
  readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

test("gateway donation policy rejects Stripe and Razorpay and leaves church_direct alone", () => {
  assert.equal(isRazorpayDonationProvider("razorpay"), true);
  assert.equal(isGatewayDonationProvider("stripe"), true);
  assert.equal(isGatewayDonationProvider("razorpay"), true);
  assert.equal(isGatewayDonationProvider("church_direct"), false);
  assert.equal(razorpayDonationSettlementAllowed(), false);
  assert.equal(gatewayDonationSettlementAllowed(), false);
  assert.throws(
    () => assertDonationProviderIsNotRazorpay("razorpay"),
    { message: RAZORPAY_DONATIONS_DISABLED_MESSAGE }
  );
  assert.throws(
    () => assertDonationProviderIsNotGateway("stripe"),
    { message: GATEWAY_DONATIONS_DISABLED_MESSAGE }
  );
  assert.doesNotThrow(() => assertDonationProviderIsNotGateway("church_direct"));
});

test("donation checkout rejects every campaign scope", () => {
  const route = src("app/api/donations/checkout/route.ts");
  assert.match(route, /GATEWAY_DONATIONS_DISABLED_MESSAGE/);
  assert.match(route, /status: 409/);
  assert.doesNotMatch(route, /createPendingDonation/);
  assert.doesNotMatch(route, /createCheckoutSession/);
  assert.doesNotMatch(route, /contentScope !== "platform_public"/);
});

test("pending donation creation cannot bypass the Razorpay ban", () => {
  const features = src("lib/postgres/features.ts");
  const createStart = features.indexOf("export async function createPendingDonation");
  const createBody = features.slice(
    createStart,
    features.indexOf("export async function setDonationCheckoutReference")
  );
  assert.match(createBody, /assertDonationProviderIsNotGateway\(input\.paymentProvider\)/);
  assert.match(createBody, /throw new Error\(GATEWAY_DONATIONS_DISABLED_MESSAGE\)/);

  const server = src("lib/donation-server.ts");
  assert.match(server, /assertDonationProviderIsNotGateway\(input\.paymentProvider\)/);
  assert.match(server, /throw new Error\(GATEWAY_DONATIONS_DISABLED_MESSAGE\)/);
});

test("donation verification and completion cannot settle Razorpay donations", () => {
  const verify = src("app/api/donations/verify-razorpay/route.ts");
  assert.match(verify, /status: 409/);
  assert.doesNotMatch(verify, /completeDonationPayment/);
  assert.doesNotMatch(verify, /fetchRazorpayPayment/);

  const server = src("lib/donation-server.ts");
  assert.match(server, /GATEWAY_DONATIONS_DISABLED_MESSAGE/);
  assert.match(server, /isGatewayDonationProvider\(existing\.paymentProvider\)/);

  const features = src("lib/postgres/features.ts");
  const completeStart = features.indexOf("export async function completeDonationPayment");
  const completeBody = features.slice(
    completeStart,
    features.indexOf("export async function failDonationPayment")
  );
  assert.match(completeBody, /isGatewayDonationProvider\(existing\.paymentProvider\)/);
  assert.match(completeBody, /existing\.paymentProvider === "church_direct"/);
  assert.match(completeBody, /return null/);
});

test("Razorpay donation webhooks cannot credit donations", () => {
  const route = src("app/api/webhooks/razorpay/route.ts");
  assert.match(route, /verifyRazorpayWebhookSignature/);
  assert.match(route, /processClaimedRazorpayWebhookEvent/);
  assert.match(route, /applyRazorpaySubscriptionEvent/);
  assert.match(route, /Donation orders are not settled here/);
  assert.doesNotMatch(route, /completeDonationPayment/);
});

test("church UPI and bank submission still records pending verification", () => {
  const submit = src("app/api/donations/submit/route.ts");
  const receiving = src("lib/donations/church-receiving.ts");
  const form = src("components/donations/donate-form.tsx");

  assert.match(submit, /submitChurchDonation/);
  assert.match(receiving, /paymentProvider: "church_direct"/);
  assert.match(receiving, /verificationStatus: "awaiting_verification"/);
  assert.match(receiving, /recordSource: "member_submission"/);
  assert.match(form, /\/api\/donations\/submit/);
  assert.match(form, /upi_qr/);
  assert.match(form, /bank_transfer/);
});

test("church verification still updates campaign totals from the verified amount", () => {
  const receiving = src("lib/donations/church-receiving.ts");
  const reviewStart = receiving.indexOf("export async function reviewChurchDonation");
  const reviewBody = receiving.slice(reviewStart);
  assert.match(reviewBody, /verificationStatus, "awaiting_verification"/);
  assert.match(reviewBody, /currentAmount: sql`\$\{donationCampaigns.currentAmount\} \+ \$\{verifiedAmount\}`/);
  assert.match(reviewBody, /intendedAmount: existing\.intendedAmount \?\? existing\.amount/);
});

test("Stripe donation webhook cannot settle or credit donations", () => {
  const route = src("app/api/webhooks/stripe/route.ts");
  assert.match(route, /verifyWebhook/);
  assert.match(route, /Donation checkout is disabled/);
  assert.doesNotMatch(route, /completeDonationPayment/);
});

test("direct donation creation rejects Stripe as well as Razorpay", () => {
  const features = src("lib/postgres/features.ts");
  const createStart = features.indexOf("export async function createPendingDonation");
  const createBody = features.slice(
    createStart,
    features.indexOf("export async function setDonationCheckoutReference")
  );
  assert.match(createBody, /assertDonationProviderIsNotGateway\(input\.paymentProvider\)/);
  assert.match(createBody, /throw new Error\(GATEWAY_DONATIONS_DISABLED_MESSAGE\)/);
  assert.throws(
    () => assertDonationProviderIsNotGateway("stripe"),
    { message: GATEWAY_DONATIONS_DISABLED_MESSAGE }
  );
});

test("church_direct submit and authorised offline recording remain available", () => {
  const receiving = src("lib/donations/church-receiving.ts");
  assert.match(receiving, /export async function submitChurchDonation/);
  assert.match(receiving, /export async function recordOfflineDonation/);
  assert.match(receiving, /paymentProvider: "church_direct"/);
  assert.match(receiving, /recordSource: "admin_offline"/);
  assert.match(receiving, /recordSource: "member_submission"/);
});

test("gateway checkout session helpers cannot collect donation funds", () => {
  const stripe = src("lib/payments/stripe-provider.ts");
  const razorpay = src("lib/payments/razorpay-provider.ts");
  assert.match(stripe, /GATEWAY_DONATIONS_DISABLED_MESSAGE/);
  assert.doesNotMatch(stripe, /checkout\.sessions\.create/);
  assert.match(razorpay, /GATEWAY_DONATIONS_DISABLED_MESSAGE/);
  assert.doesNotMatch(razorpay, /api\.razorpay\.com\/v1\/orders/);
});

test("pending legacy gateway donation helpers do not rewrite records", () => {
  const features = src("lib/postgres/features.ts");
  const bindStart = features.indexOf("export async function setDonationCheckoutReference");
  const bindBody = features.slice(
    bindStart,
    features.indexOf("export async function completeDonationPayment")
  );
  assert.doesNotMatch(bindBody, /\.update\(donations\)/);

  const failStart = features.indexOf("export async function failDonationPayment");
  const failBody = features.slice(
    failStart,
    features.indexOf("export async function listUserNotifications")
  );
  assert.doesNotMatch(failBody, /\.update\(donations\)/);
  assert.match(failBody, /return false/);
});

test("SaaS Razorpay subscription checkout and webhooks remain intact", () => {
  const create = src("app/api/subscription/razorpay/create/route.ts");
  const verify = src("app/api/subscription/razorpay/verify/route.ts");
  const webhook = src("app/api/webhooks/razorpay/route.ts");
  const cancel = src("app/api/subscription/razorpay/cancel/route.ts");

  assert.match(create, /createRazorpaySubscription/);
  assert.match(create, /requireBillingAdmin/);
  assert.match(verify, /verifyRazorpaySubscriptionSignature/);
  assert.match(verify, /markRazorpayCheckoutAuthorized/);
  assert.match(cancel, /cancelOrganizationRazorpaySubscription/);
  assert.match(webhook, /subscriptionEvent.event.startsWith\("subscription."\)/);
  assert.match(webhook, /failSubscriptionCheckoutByProviderId/);
});
