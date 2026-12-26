import { createHash } from "node:crypto";

import {
  IN_PROGRESS_PROVIDER_STATUSES,
  isTerminalProviderStatus,
} from "./checkout-claim";
import { unusedCheckoutCancelDecision } from "./razorpay-checkout-failure";

/** After a create with no persisted id, wait before treating a complete empty search as unused. */
export const ORPHAN_SEARCH_SETTLE_MS = 180_000;

export const RAZORPAY_SUBSCRIPTION_LIST_PAGE_SIZE = 100;
export const RAZORPAY_SUBSCRIPTION_LIST_MAX_PAGES = 10;

export type CheckoutRecoveryKind =
  | "processing"
  | "paid"
  | "reusable"
  | "terminal"
  | "needs_attention"
  | "unverified";

export type OrphanSubscriptionCandidate = {
  id: string;
  status: string;
  plan_id?: string;
  created_at?: number | string | null;
  notes?: Record<string, string> | null;
};

export type OrphanSearchResult =
  | { kind: "failed" }
  | { kind: "incomplete"; items: OrphanSubscriptionCandidate[] }
  | { kind: "complete"; items: OrphanSubscriptionCandidate[] };

export type OrphanRecoveryDecision =
  | { action: "recover"; subscriptionId: string }
  | { action: "wait"; reason: "unverified" | "ambiguous" | "settling" }
  | { action: "create" };

export function checkoutRecoveryKind(input: {
  status?: string | null;
  hasPaidCharge?: boolean;
}): CheckoutRecoveryKind {
  const status = input.status?.trim().toLowerCase() ?? "";
  if (!status) return "unverified";
  if (input.hasPaidCharge || status === "active") return "paid";
  if (IN_PROGRESS_PROVIDER_STATUSES.has(status)) return "processing";
  if (status === "created") return "reusable";
  if (status === "halted" || status === "paused") return "needs_attention";
  if (isTerminalProviderStatus(status)) return "terminal";
  return "unverified";
}

export function customerPendingCheckoutMessage(input: {
  status?: string | null;
  reason?: "processing" | "unverified" | "in_flight" | "orphan";
}): string {
  const status = input.status?.trim().toLowerCase() ?? "";
  if (input.reason === "orphan" || input.reason === "unverified") {
    return "Checkout is still being confirmed with the payment provider. Paid access will appear automatically if the payment completes. A second subscription will not be created.";
  }
  if (status === "authenticated") {
    return "Your payment authorization is still processing. Paid access will appear when Razorpay confirms the charge. You can leave this page; a second subscription will not be created.";
  }
  if (status === "pending") {
    return "Your subscription payment is still processing. Razorpay may retry the charge. Paid access will appear automatically if it succeeds. A second subscription will not be created.";
  }
  return "Payment or mandate processing is still in progress. Paid access will appear automatically if it completes. A second subscription will not be created.";
}

export function customerActivatedCheckoutMessage(): string {
  return "Your subscription is active.";
}

export function matchOrphanCheckoutSubscriptions({
  attemptId,
  organizationId,
  planId,
  requestId,
  items,
}: {
  attemptId: string;
  organizationId: string;
  planId: string;
  requestId?: string | null;
  items: OrphanSubscriptionCandidate[];
}): OrphanSubscriptionCandidate[] {
  const attempt = attemptId.trim();
  const organization = organizationId.trim();
  const plan = planId.trim();
  const request = requestId?.trim() || null;
  void organization;
  void plan;
  void request;
  return items.filter(
    (item) => item.notes?.checkoutAttemptId?.trim() === attempt
  );
}

export function canGrantOrphanCreate(
  status: string | null | undefined,
  providerStatus?: string | null
): boolean {
  const attemptStatus = (status ?? "").trim().toLowerCase();
  if (attemptStatus === "creating") return true;
  return (
    (attemptStatus === "failed" || attemptStatus === "abandoned") &&
    (providerStatus ?? "").trim().toLowerCase() === "create_rejected"
  );
}

export function correlateTrustedCheckoutAttempt({
  liveSubscriptionId,
  notes,
  attemptByProviderId,
  organizationAttempt,
}: {
  liveSubscriptionId: string;
  notes?: Record<string, string> | null;
  attemptByProviderId: {
    id: string;
    organizationId: string;
    providerSubscriptionId?: string | null;
  } | null;
  organizationAttempt: {
    id: string;
    organizationId: string;
    providerSubscriptionId?: string | null;
  } | null;
}):
  | { kind: "matched"; attemptId: string; organizationId: string }
  | { kind: "rejected" }
  | { kind: "none" } {
  const liveId = liveSubscriptionId.trim();
  if (attemptByProviderId) {
    const storedId = attemptByProviderId.providerSubscriptionId?.trim() || liveId;
    if (storedId !== liveId) return { kind: "rejected" };
    return {
      kind: "matched",
      attemptId: attemptByProviderId.id,
      organizationId: attemptByProviderId.organizationId,
    };
  }

  const notesOrganizationId = notes?.organizationId?.trim() || "";
  if (!notesOrganizationId || !organizationAttempt) return { kind: "none" };
  if (organizationAttempt.organizationId !== notesOrganizationId) {
    return { kind: "rejected" };
  }

  const notesAttemptId = notes?.checkoutAttemptId?.trim() || "";
  if (!notesAttemptId) {
    return { kind: "none" };
  }
  if (notesAttemptId !== organizationAttempt.id) {
    return { kind: "rejected" };
  }

  const storedProviderId = organizationAttempt.providerSubscriptionId?.trim() || "";
  if (storedProviderId && storedProviderId !== liveId) {
    return { kind: "rejected" };
  }

  return {
    kind: "matched",
    attemptId: organizationAttempt.id,
    organizationId: organizationAttempt.organizationId,
  };
}

export function evaluateOrphanCreateRecovery({
  search,
  matches,
  attemptAgeMs,
  settleMs = ORPHAN_SEARCH_SETTLE_MS,
}: {
  search: OrphanSearchResult;
  matches: OrphanSubscriptionCandidate[];
  attemptAgeMs: number;
  settleMs?: number;
}): OrphanRecoveryDecision {
  if (search.kind === "failed") {
    return { action: "wait", reason: "unverified" };
  }
  if (matches.length === 1 && matches[0]?.id?.trim()) {
    return { action: "recover", subscriptionId: matches[0].id.trim() };
  }
  if (matches.length > 1) {
    return { action: "wait", reason: "ambiguous" };
  }
  if (search.kind === "incomplete") {
    return { action: "wait", reason: "unverified" };
  }
  if (attemptAgeMs < settleMs) {
    return { action: "wait", reason: "settling" };
  }
  return { action: "create" };
}

export function rollbackCancelDecision(input: {
  localSubscriptionId?: string | null;
  targetSubscriptionId: string;
  providerStatus?: string | null;
}): ReturnType<typeof unusedCheckoutCancelDecision> {
  return unusedCheckoutCancelDecision(input);
}

export function trustedWebhookWrite(input: {
  liveStatus: string;
  hasPaidCharge: boolean;
  livePaidAccess: boolean;
}): {
  localStatus: "active" | "past_due" | "canceled" | "incomplete";
  grantsPaidAccess: boolean;
} {
  const status = input.liveStatus.trim().toLowerCase();
  if (input.livePaidAccess || (status === "active" && input.hasPaidCharge)) {
    return { localStatus: "active", grantsPaidAccess: true };
  }
  if (status === "active") {
    return { localStatus: "active", grantsPaidAccess: true };
  }
  if (status === "pending" || status === "halted" || status === "paused") {
    return { localStatus: "past_due", grantsPaidAccess: false };
  }
  if (isTerminalProviderStatus(status)) {
    return { localStatus: "canceled", grantsPaidAccess: false };
  }
  return { localStatus: "incomplete", grantsPaidAccess: false };
}

export function delayedFailureCannotRevokePaidAccess(input: {
  localPaidAccess: boolean;
  livePaidAccess: boolean;
  liveStatus: string;
}): boolean {
  if (!input.localPaidAccess) return false;
  if (input.livePaidAccess) return true;
  const status = input.liveStatus.trim().toLowerCase();
  return status === "active" || IN_PROGRESS_PROVIDER_STATUSES.has(status);
}

function lockKeys(scope: string): [number, number] {
  const digest = createHash("sha256").update(scope).digest();
  return [digest.readInt32BE(0), digest.readInt32BE(4)];
}

export function razorpayEventLockKeys(eventId: string): [number, number] {
  return lockKeys(`razorpay:event:${eventId}`);
}

export function razorpaySubscriptionLockKeys(subscriptionId: string): [number, number] {
  return lockKeys(`razorpay:subscription:${subscriptionId}`);
}

export async function runSerializedSubscriptionWork<T>(
  locks: Map<string, Promise<void>>,
  subscriptionId: string,
  work: () => Promise<T>
): Promise<T> {
  const previous = locks.get(subscriptionId) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  locks.set(
    subscriptionId,
    previous.then(() => current)
  );
  await previous;
  try {
    return await work();
  } finally {
    release();
    if (locks.get(subscriptionId) === current) {
      locks.delete(subscriptionId);
    }
  }
}
