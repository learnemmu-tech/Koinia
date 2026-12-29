import type {
  ChurchSubscription,
  PlanId,
  SubscriptionFeatureFlags,
  TrialLifecycle,
} from "@/types/subscription";

export const TRIAL_DURATION_DAYS = 14;
export const SHEPHERD_TRIAL_DAYS = 10;
export const TRIAL_EXPIRED_MESSAGE =
  "Your 14-day trial has ended. Existing content is preserved and remains available to view. Upgrade your plan to continue creating and managing your church.";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type TrialLifecycleEventKey =
  | "trial_day_8"
  | "trial_day_10"
  | "trial_day_12"
  | "trial_day_13"
  | "trial_day_14"
  | "trial_expired";

export type SubscriptionEntitlement = "paid" | "trial" | "expired";

type EntitlementSubscription = Pick<
  ChurchSubscription,
  | "planId"
  | "status"
  | "trialStart"
  | "trialEnd"
  | "currentPeriodEnd"
  | "cancelAtPeriodEnd"
>;

export const EXPIRED_FEATURE_FLAGS: SubscriptionFeatureFlags = {
  canCreateSongs: false,
  canCreateSermons: false,
  canCreateArticles: false,
  canCreateEvents: false,
  canCreateDonations: false,
  canUseShepherdAi: false,
  canCreateChurches: false,
  canUseEmailNotifications: false,
  canUseAnalytics: false,
  canUseAdvancedAnalytics: false,
  canCustomizeBranding: false,
  canUseEventRegistration: false,
  canInviteAdmins: false,
  canUseWhiteLabel: false,
  canUseCustomDomain: false,
  canUseApiAccess: false,
  hasPrioritySupport: false,
  hasDedicatedSupport: false,
  hasSla: false,
};

export function getTrialEndDate(trialStart: Date): Date {
  return new Date(trialStart.getTime() + TRIAL_DURATION_DAYS * MS_PER_DAY);
}

/**
 * Paid entitlement policy (unchanged grace window):
 * - `active` grants access only while `currentPeriodEnd` is in the future.
 * - `past_due` keeps the already-paid period. A failed renewal does not cut
 *   access before `currentPeriodEnd`. After that instant, `past_due` grants nothing.
 * - `canceled` grants access only when `cancelAtPeriodEnd` is true and the period is open.
 * - `incomplete`, including FS-07 refund and chargeback holds, never grants paid access.
 * - A missing or expired `currentPeriodEnd` never grants paid access.
 * - An unverified payment never grants entitlement by itself.
 */
export function hasActivePaidEntitlement(
  subscription: EntitlementSubscription,
  now = Date.now()
): boolean {
  if (subscription.planId === "free") return false;
  if (subscription.currentPeriodEnd == null) return false;
  if (subscription.currentPeriodEnd <= now) return false;
  if (subscription.status === "active") return true;
  if (subscription.status === "past_due") return true;
  if (subscription.status === "canceled" && subscription.cancelAtPeriodEnd) {
    return true;
  }
  return false;
}

export function resolveTrialWindow(
  subscription: Pick<ChurchSubscription, "trialStart" | "trialEnd">,
  fallbackStart?: number | Date | null,
  now = Date.now()
): { trialStart: number; trialEnd: number } | null {
  let trialStart = subscription.trialStart ?? undefined;
  let trialEnd = subscription.trialEnd ?? undefined;
  const fallback =
    fallbackStart instanceof Date ? fallbackStart.getTime() : fallbackStart ?? undefined;

  if (trialStart == null && trialEnd == null && fallback != null) {
    trialStart = fallback;
  }
  if (trialStart == null && trialEnd != null) {
    trialStart = trialEnd - TRIAL_DURATION_DAYS * MS_PER_DAY;
  }
  if (trialStart != null && trialEnd == null) {
    trialEnd = getTrialEndDate(new Date(trialStart)).getTime();
  }
  if (trialStart == null || trialEnd == null) return null;
  void now;
  return { trialStart, trialEnd };
}

export function getSubscriptionEntitlement(
  subscription: EntitlementSubscription,
  now = Date.now(),
  fallbackStart?: number | Date | null
): SubscriptionEntitlement {
  if (hasActivePaidEntitlement(subscription, now)) return "paid";
  const window = resolveTrialWindow(subscription, fallbackStart, now);
  if (!window) return "expired";
  return now >= window.trialEnd ? "expired" : "trial";
}

export function getDueTrialLifecycleEventKeys(
  lifecycle: TrialLifecycle
): TrialLifecycleEventKey[] {
  if (lifecycle.access === "paid") return [];
  if (lifecycle.phase === "expired" || lifecycle.access === "expired") {
    return ["trial_expired"];
  }
  if (!lifecycle.isTrial || lifecycle.daysIntoTrial == null) return [];

  const days = lifecycle.daysIntoTrial;
  const keys: TrialLifecycleEventKey[] = [];
  if (days >= 8) keys.push("trial_day_8");
  if (days >= 10) keys.push("trial_day_10");
  if (days >= 12) keys.push("trial_day_12");
  if (days >= 13) keys.push("trial_day_13");
  if (days >= 14) keys.push("trial_day_14");
  return keys;
}

/** Organization exists, but the administrator has not confirmed a trial yet. */
export function notStartedTrialLifecycle(): TrialLifecycle {
  return {
    isTrial: false,
    phase: "none",
    access: "trial",
    daysIntoTrial: null,
    daysRemaining: null,
    shepherdAiAvailable: false,
    shepherdDaysRemaining: null,
  };
}

export function isTrialNotStarted(
  subscription: Pick<EntitlementSubscription, "status" | "trialStart" | "trialEnd">
): boolean {
  return (
    subscription.status === "incomplete" &&
    subscription.trialStart == null &&
    subscription.trialEnd == null
  );
}

export function getTrialLifecycle(
  subscription: EntitlementSubscription,
  now = Date.now(),
  fallbackStart?: number | Date | null
): TrialLifecycle {
  if (hasActivePaidEntitlement(subscription, now)) {
    return {
      isTrial: false,
      phase: "none",
      access: "paid",
      daysIntoTrial: null,
      daysRemaining: null,
      shepherdAiAvailable: true,
      shepherdDaysRemaining: null,
    };
  }

  const window = resolveTrialWindow(subscription, fallbackStart, now);
  if (!window) {
    return {
      isTrial: false,
      phase: "expired",
      access: "expired",
      daysIntoTrial: null,
      daysRemaining: null,
      shepherdAiAvailable: false,
      shepherdDaysRemaining: 0,
    };
  }

  const { trialStart, trialEnd } = window;
  const expired = now >= trialEnd;
  const daysIntoTrial = Math.max(
    1,
    Math.floor((now - trialStart) / MS_PER_DAY) + 1
  );
  const daysRemaining = expired
    ? 0
    : Math.max(0, Math.ceil((trialEnd - now) / MS_PER_DAY));
  const shepherdAiAvailable = !expired && daysIntoTrial <= SHEPHERD_TRIAL_DAYS;
  const shepherdDaysRemaining = shepherdAiAvailable
    ? Math.max(0, SHEPHERD_TRIAL_DAYS - daysIntoTrial + 1)
    : 0;

  let phase: TrialLifecycle["phase"] = "active";
  if (expired) phase = "expired";
  else if (daysIntoTrial >= 12) phase = "urgent";
  else if (daysIntoTrial >= 8) phase = "reminder";

  return {
    isTrial: true,
    phase,
    access: expired ? "expired" : "trial",
    daysIntoTrial,
    daysRemaining,
    shepherdAiAvailable,
    shepherdDaysRemaining,
  };
}

export type PricingPaidPlanId = Extract<PlanId, "starter" | "professional">;

export type PricingCtaState =
  | { kind: "loading" }
  | { kind: "current_plan" }
  | { kind: "current_trial" }
  | { kind: "pending" }
  | { kind: "subscribe"; label: "Start Subscription" }
  | { kind: "upgrade"; label: "Upgrade" };

export function resolvePricingPaidPlanCta({
  planId,
  subscription,
  trial,
  loading,
  now = Date.now(),
}: {
  planId: PricingPaidPlanId;
  subscription?: EntitlementSubscription | null;
  trial?: Pick<TrialLifecycle, "access" | "isTrial"> | null;
  loading: boolean;
  now?: number;
}): PricingCtaState {
  if (loading) return { kind: "loading" };

  if (subscription && hasActivePaidEntitlement(subscription, now)) {
    if (subscription.planId === planId) return { kind: "current_plan" };
    if (planId === "professional" && subscription.planId === "starter") {
      return { kind: "upgrade", label: "Upgrade" };
    }
    return { kind: "subscribe", label: "Start Subscription" };
  }

  if (subscription?.status === "incomplete" && subscription.planId === planId) {
    return { kind: "pending" };
  }

  if (trial?.access === "trial" && trial.isTrial) {
    return { kind: "upgrade", label: "Upgrade" };
  }

  return { kind: "subscribe", label: "Start Subscription" };
}

export function resolvePricingTrialCta({
  trial,
  loading,
}: {
  trial?: Pick<TrialLifecycle, "access" | "isTrial"> | null;
  loading: boolean;
}): "loading" | "current_trial" | "signup" {
  if (loading) return "loading";
  if (trial?.access === "trial" && trial.isTrial) return "current_trial";
  return "signup";
}
