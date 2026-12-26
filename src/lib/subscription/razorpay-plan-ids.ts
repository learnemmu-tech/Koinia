import "server-only";

import { isPlanPromotionActive } from "@/lib/subscription/plans";
import type { BillingInterval, PlanId } from "@/types/subscription";

export type PurchasablePlanId = Extract<PlanId, "starter" | "professional">;

export const RAZORPAY_PLAN_ENV = {
  starter: {
    monthly: {
      regular: "RAZORPAY_STARTER_MONTHLY_PLAN_ID",
      offer: "RAZORPAY_STARTER_MONTHLY_OFFER_PLAN_ID",
      legacy: ["RAZORPAY_STARTER_PLAN_ID", "RAZORPAY_STARTER_PLAN_ID_PROMO"],
    },
    yearly: {
      regular: "RAZORPAY_STARTER_YEARLY_PLAN_ID",
      offer: "RAZORPAY_STARTER_YEARLY_OFFER_PLAN_ID",
      legacy: [] as string[],
    },
  },
  professional: {
    monthly: {
      regular: "RAZORPAY_PRO_MONTHLY_PLAN_ID",
      offer: "RAZORPAY_PRO_MONTHLY_OFFER_PLAN_ID",
      legacy: ["RAZORPAY_PROFESSIONAL_PLAN_ID", "RAZORPAY_PROFESSIONAL_PLAN_ID_PROMO"],
    },
    yearly: {
      regular: "RAZORPAY_PRO_YEARLY_PLAN_ID",
      offer: "RAZORPAY_PRO_YEARLY_OFFER_PLAN_ID",
      legacy: [] as string[],
    },
  },
} as const;

/** Expected Razorpay item amounts in paise (INR). */
export const RAZORPAY_PLAN_AMOUNT_PAISE = {
  starter: { monthly: { regular: 149900, offer: 99900 }, yearly: { regular: 1499000, offer: 999000 } },
  professional: { monthly: { regular: 249900, offer: 149900 }, yearly: { regular: 2499000, offer: 1499000 } },
} as const;

function readEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value || null;
}

export function resolveCheckoutCampaign(now = new Date()): "offer" | "regular" {
  return isPlanPromotionActive(now) ? "offer" : "regular";
}

export function razorpayPlanEnvName(
  planId: PurchasablePlanId,
  interval: BillingInterval,
  campaign: "offer" | "regular"
): string {
  const tier = planId === "starter" ? RAZORPAY_PLAN_ENV.starter : RAZORPAY_PLAN_ENV.professional;
  const period = interval === "yearly" ? tier.yearly : tier.monthly;
  return campaign === "offer" ? period.offer : period.regular;
}

export function expectedPlanAmountPaise(
  planId: PurchasablePlanId,
  interval: BillingInterval,
  campaign: "offer" | "regular"
): number {
  const tier = planId === "starter" ? RAZORPAY_PLAN_AMOUNT_PAISE.starter : RAZORPAY_PLAN_AMOUNT_PAISE.professional;
  const period = interval === "yearly" ? tier.yearly : tier.monthly;
  return campaign === "offer" ? period.offer : period.regular;
}

export function getRazorpayPlanId(
  planId: PurchasablePlanId,
  interval: BillingInterval,
  now = new Date()
): { razorpayPlanId: string; envName: string; campaign: "offer" | "regular" } {
  const campaign = resolveCheckoutCampaign(now);
  const envName = razorpayPlanEnvName(planId, interval, campaign);
  const value = readEnv(envName);
  if (value) return { razorpayPlanId: value, envName, campaign };
  throw new Error(`${envName} is not configured.`);
}

function allMappedIds(planId: PurchasablePlanId): string[] {
  const tier = planId === "starter" ? RAZORPAY_PLAN_ENV.starter : RAZORPAY_PLAN_ENV.professional;
  const names = [
    tier.monthly.regular,
    tier.monthly.offer,
    tier.yearly.regular,
    tier.yearly.offer,
    ...tier.monthly.legacy,
    ...tier.yearly.legacy,
  ];
  if (planId === "starter") {
    names.push("RAZORPAY_STARTER_PLAN_ID", "RAZORPAY_STARTER_PLAN_ID_PROMO");
  }
  if (planId === "professional") {
    names.push("RAZORPAY_PROFESSIONAL_PLAN_ID", "RAZORPAY_PROFESSIONAL_PLAN_ID_PROMO");
  }
  return names.map(readEnv).filter((id): id is string => Boolean(id));
}

export function getPlanIdFromRazorpayPlanId(
  value: string | null | undefined
): PurchasablePlanId | null {
  const normalized = value?.trim() ?? "";
  if (!normalized) return null;
  if (allMappedIds("starter").includes(normalized)) return "starter";
  if (allMappedIds("professional").includes(normalized)) return "professional";
  return null;
}

export function razorpayPeriodMatchesInterval(period: string, interval: BillingInterval): boolean {
  const normalized = period.trim().toLowerCase();
  if (interval === "yearly") return normalized === "yearly" || normalized === "year";
  return normalized === "monthly" || normalized === "month";
}
