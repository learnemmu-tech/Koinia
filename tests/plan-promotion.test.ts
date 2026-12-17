import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const plans = readFileSync(join(root, "src/lib/subscription/plans.ts"), "utf8");
const mapping = readFileSync(join(root, "src/lib/subscription/razorpay-plan-ids.ts"), "utf8");
const env = readFileSync(join(root, "src/lib/env.ts"), "utf8");
const button = readFileSync(join(root, "src/components/subscription/razorpay-subscription-button.tsx"), "utf8");
const createRoute = readFileSync(join(root, "src/app/api/subscription/razorpay/create/route.ts"), "utf8");
const payments = readFileSync(join(root, "src/lib/payments/razorpay-subscriptions.ts"), "utf8");
const subscriptionServer = readFileSync(
  join(root, "src/lib/subscription/razorpay-subscription-server.ts"),
  "utf8"
);

function isPlanPromotionActive(now: Date): boolean {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return day >= "2026-12-07" && day <= "2027-01-31";
}

test("campaign is inclusive of 31 Jan 2027 Asia/Kolkata and ends 1 Feb", () => {
  assert.equal(isPlanPromotionActive(new Date("2026-12-06T18:29:00.000Z")), false);
  assert.equal(isPlanPromotionActive(new Date("2026-12-06T18:30:00.000Z")), true);
  assert.equal(isPlanPromotionActive(new Date("2027-01-31T18:29:00.000Z")), true);
  assert.equal(isPlanPromotionActive(new Date("2027-01-31T18:30:00.000Z")), false);
  assert.match(plans, /start: "2026-12-07"/);
  assert.match(plans, /end: "2027-01-31"/);
  assert.match(plans, /regularFrom: "2027-02-01"/);
  assert.match(plans, /timeZone: "Asia\/Kolkata"/);
});

test("approved promotional and regular catalog amounts", () => {
  assert.match(plans, /starter: \{ monthly: 999, yearly: 9990 \}/);
  assert.match(plans, /professional: \{ monthly: 1499, yearly: 14990 \}/);
  assert.match(plans, /monthlyPrice: 1499/);
  assert.match(plans, /yearlyPrice: 14990/);
  assert.match(plans, /monthlyPrice: 2499/);
  assert.match(plans, /yearlyPrice: 24990/);
});

test("server maps eight live Razorpay env names without client IDs", () => {
  const ids = [
    "RAZORPAY_STARTER_MONTHLY_OFFER_PLAN_ID",
    "RAZORPAY_PRO_MONTHLY_OFFER_PLAN_ID",
    "RAZORPAY_STARTER_YEARLY_OFFER_PLAN_ID",
    "RAZORPAY_PRO_YEARLY_OFFER_PLAN_ID",
    "RAZORPAY_STARTER_MONTHLY_PLAN_ID",
    "RAZORPAY_PRO_MONTHLY_PLAN_ID",
    "RAZORPAY_STARTER_YEARLY_PLAN_ID",
    "RAZORPAY_PRO_YEARLY_PLAN_ID",
  ];
  for (const name of ids) {
    assert.match(mapping, new RegExp(name));
    assert.match(env, new RegExp(name));
  }
  assert.doesNotMatch(button, /NEXT_PUBLIC_RAZORPAY_/);
  assert.match(createRoute, /billingInterval === "yearly"/);
});

test("new checkout does not fall back to legacy Razorpay plan env vars", () => {
  const checkoutResolver = mapping.slice(
    mapping.indexOf("export function getRazorpayPlanId"),
    mapping.indexOf("function allMappedIds")
  );
  assert.match(checkoutResolver, /is not configured/);
  assert.doesNotMatch(checkoutResolver, /RAZORPAY_STARTER_PLAN_ID_PROMO/);
  assert.doesNotMatch(checkoutResolver, /RAZORPAY_PROFESSIONAL_PLAN_ID_PROMO/);
  assert.doesNotMatch(checkoutResolver, /legacyOffer/);
  assert.match(mapping, /function allMappedIds/);
  assert.match(mapping, /RAZORPAY_STARTER_PLAN_ID_PROMO/);
  assert.match(mapping, /RAZORPAY_PROFESSIONAL_PLAN_ID/);
});

test("subscription create requires configured total_count and verified billing interval", () => {
  assert.match(payments, /parseRazorpaySubscriptionTotalCount\(process\.env\.RAZORPAY_SUBSCRIPTION_TOTAL_COUNT\)/);
  assert.doesNotMatch(payments, /\?\? 1200/);
  assert.match(subscriptionServer, /Unable to determine billing interval/);
  assert.doesNotMatch(
    subscriptionServer.slice(
      subscriptionServer.indexOf("async function billingIntervalForPlan"),
      subscriptionServer.indexOf("async function confirmedSubscription")
    ),
    /return "monthly" as const/
  );
});
