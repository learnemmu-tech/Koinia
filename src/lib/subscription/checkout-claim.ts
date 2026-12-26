import type { PlanId } from "@/types/subscription";

export const TERMINAL_PROVIDER_STATUSES = new Set([
  "cancelled",
  "completed",
  "expired",
  "failed",
  "abandoned",
]);

export const TERMINAL_CHECKOUT_ATTEMPT_STATUSES = new Set([
  "failed",
  "cancelled",
  "expired",
  "abandoned",
]);

/** Statuses that still represent an existing Razorpay billing relationship. */
export const OPEN_PROVIDER_STATUSES = new Set([
  "created",
  "authenticated",
  "pending",
  "active",
  "halted",
  "paused",
]);

/** Payment or mandate processing may still complete. Never cancel or replace. */
export const IN_PROGRESS_PROVIDER_STATUSES = new Set([
  "authenticated",
  "pending",
]);

/** Only `created` can be reopened in Razorpay Standard Checkout. */
export const CHECKOUT_REUSABLE_PROVIDER_STATUS = "created";

/** In-flight `creating` rows without a provider id. After this, a refresh may reclaim. */
export const CREATING_IN_FLIGHT_MS = 90_000;

/** Create was issued or the provider outcome is unknown. Never grant another create. */
export const UNCERTAIN_CHECKOUT_STATUS = "uncertain";

export type CheckoutAttemptSnapshot = {
  requestId: string;
  planId: string;
  status: string;
  providerSubscriptionId: string | null;
  providerStatus: string | null;
  updatedAt: Date;
};

export type ProviderLookup =
  | { kind: "none" }
  | { kind: "unreachable" }
  | { kind: "found"; status: string; hasPaidCharge?: boolean };

export type CheckoutClaimDecision =
  | { action: "insert" }
  | { action: "scheduled" }
  | { action: "reuse" }
  | { action: "already_active" }
  | { action: "replace"; cancelProviderId?: string }
  | { action: "recover_orphan" }
  | { action: "conflict"; reason: "in_flight" | "processing" | "unverified" };

export function isOpenProviderStatus(status: string | null | undefined): boolean {
  return OPEN_PROVIDER_STATUSES.has((status ?? "").trim().toLowerCase());
}

export function isTerminalProviderStatus(status: string | null | undefined): boolean {
  return TERMINAL_PROVIDER_STATUSES.has((status ?? "").trim().toLowerCase());
}

/** Peek/lock mismatches and empty lookups are unverified, not reusable. */
export function resolveProviderLookupForClaim({
  lockedProviderId,
  peekedProviderId,
  lookup,
}: {
  lockedProviderId: string | null | undefined;
  peekedProviderId: string | null | undefined;
  lookup: ProviderLookup;
}): ProviderLookup {
  const locked = lockedProviderId?.trim() || null;
  if (!locked) return { kind: "none" };
  const peeked = peekedProviderId?.trim() || null;
  if (locked !== peeked) return { kind: "unreachable" };
  if (lookup.kind === "none") return { kind: "unreachable" };
  return lookup;
}

export function evaluateCheckoutClaim({
  existing,
  requestId,
  planId,
  now,
  creatingInFlightMs = CREATING_IN_FLIGHT_MS,
  provider,
}: {
  existing: CheckoutAttemptSnapshot | null;
  requestId: string;
  planId: Extract<PlanId, "starter" | "professional">;
  now: number;
  creatingInFlightMs?: number;
  provider: ProviderLookup;
}): CheckoutClaimDecision {
  void requestId;
  if (!existing) return { action: "insert" };

  const attemptStatus = existing.status.toLowerCase();
  if (attemptStatus === "scheduled" && existing.planId === planId) {
    return { action: "scheduled" };
  }

  const providerId = existing.providerSubscriptionId?.trim() || null;
  const creatingInFlight =
    attemptStatus === "creating" &&
    !providerId &&
    now - existing.updatedAt.getTime() < creatingInFlightMs;

  if (creatingInFlight) {
    return { action: "conflict", reason: "in_flight" };
  }

  if (!providerId) {
    return { action: "recover_orphan" };
  }

  if (provider.kind === "none" || provider.kind === "unreachable") {
    return { action: "conflict", reason: "unverified" };
  }

  const providerStatus = provider.status.toLowerCase();
  if (providerStatus === "active" || providerStatus === "halted" || providerStatus === "paused") {
    return { action: "already_active" };
  }
  if (IN_PROGRESS_PROVIDER_STATUSES.has(providerStatus)) {
    if (provider.hasPaidCharge) return { action: "already_active" };
    return { action: "conflict", reason: "processing" };
  }
  if (
    providerStatus === CHECKOUT_REUSABLE_PROVIDER_STATUS &&
    existing.planId === planId
  ) {
    return { action: "reuse" };
  }
  if (
    providerStatus === CHECKOUT_REUSABLE_PROVIDER_STATUS &&
    existing.planId !== planId
  ) {
    return { action: "replace", cancelProviderId: providerId };
  }
  if (isTerminalProviderStatus(providerStatus)) {
    return { action: "replace" };
  }
  if (attemptStatus === "scheduled") {
    return { action: "conflict", reason: "processing" };
  }
  return { action: "conflict", reason: "processing" };
}

export const DEFINITIVE_CREATE_REJECTION = "create_rejected";

export function isUncertainCheckoutAttempt(input: {
  status: string;
  providerSubscriptionId?: string | null;
  providerStatus?: string | null;
}): boolean {
  if (input.providerSubscriptionId?.trim()) return false;
  const status = input.status.trim().toLowerCase();
  if (status === UNCERTAIN_CHECKOUT_STATUS || status === "pending") return true;
  if (status === "failed" || status === "abandoned") {
    return input.providerStatus?.trim().toLowerCase() !== DEFINITIVE_CREATE_REJECTION;
  }
  return false;
}

export type CreateOwnershipReclaimDecision =
  | { action: "grant" }
  | { action: "has_provider" }
  | { action: "conflict"; reason: "in_flight" | "processing" | "unverified" };

/**
 * Reclaim after orphan search. A missing provider id is not enough to grant
 * create: uncertain ownership stays exclusive until recovery finds the
 * original subscription or a definitive unused outcome is stored.
 */
export function evaluateCreateOwnershipReclaim({
  existing,
  now,
  creatingInFlightMs = CREATING_IN_FLIGHT_MS,
}: {
  existing: CheckoutAttemptSnapshot | null;
  now: number;
  creatingInFlightMs?: number;
}): CreateOwnershipReclaimDecision {
  if (!existing) return { action: "grant" };
  if (existing.providerSubscriptionId?.trim()) return { action: "has_provider" };

  const status = existing.status.trim().toLowerCase();
  if (isUncertainCheckoutAttempt(existing)) {
    return { action: "conflict", reason: "unverified" };
  }
  if (
    status === "creating" ||
    ((status === "failed" || status === "abandoned") &&
      existing.providerStatus?.trim().toLowerCase() === DEFINITIVE_CREATE_REJECTION)
  ) {
    if (
      status === "creating" &&
      now - existing.updatedAt.getTime() < creatingInFlightMs
    ) {
      return { action: "conflict", reason: "in_flight" };
    }
    return { action: "grant" };
  }
  return { action: "conflict", reason: "processing" };
}

export type ActivationLinkDecision =
  | { action: "activate" }
  | { action: "conflict"; reason: "open" | "unverified" };

/**
 * Activation may replace a stored Razorpay id only when the incoming id is
 * the same or a trusted live lookup shows the existing subscription is terminal.
 * Scheduled plan-change status does not authorize overwriting an open or
 * unreachable subscription.
 */
export function evaluateSubscriptionActivationLink({
  existingRazorpayId,
  incomingRazorpayId,
  existingLookup,
  attemptStatus,
}: {
  existingRazorpayId?: string | null;
  incomingRazorpayId: string;
  existingLookup:
    | { kind: "none" }
    | { kind: "unreachable" }
    | { kind: "found"; status: string };
  attemptStatus?: string | null;
}): ActivationLinkDecision {
  const existingId = existingRazorpayId?.trim() || null;
  const incomingId = incomingRazorpayId.trim();
  if (!existingId || existingId === incomingId) {
    return { action: "activate" };
  }
  void attemptStatus;
  if (existingLookup.kind === "none") {
    return { action: "activate" };
  }
  if (existingLookup.kind === "unreachable") {
    return { action: "conflict", reason: "unverified" };
  }
  if (isTerminalProviderStatus(existingLookup.status)) {
    return { action: "activate" };
  }
  return { action: "conflict", reason: "open" };
}
