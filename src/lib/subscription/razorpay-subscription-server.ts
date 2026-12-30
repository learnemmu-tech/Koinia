import "server-only";

import { and, eq } from "drizzle-orm";

import { db, getPool } from "@/db";
import { createHash } from "crypto";
import {
  billingReceipts,
  subscriptionCheckoutAttempts,
  subscriptions,
  subscriptionWebhookEvents,
} from "@/db/schema";
import { sql } from "drizzle-orm";
import type { PlanId } from "@/types/subscription";
import {
  cancelRazorpaySubscription,
  fetchRazorpayPlan,
  fetchRazorpaySubscription,
  fetchRazorpaySubscriptionInvoices,
  getPlanIdFromRazorpayPlanId,
  listRazorpaySubscriptions,
  mapRazorpayPeriodDate,
  type RazorpayInvoiceResponse,
  type RazorpaySubscriptionResponse,
} from "@/lib/payments/razorpay-subscriptions";
import {
  billingIntervalFromPeriod,
  chargeConfirmsPaidAccess,
  deferredSubscriptionStart,
  periodEndFromPlan,
} from "@/lib/subscription/billing-eligibility";
import { recordPaidRazorpayInvoices } from "@/lib/subscription/billing-receipts";
import {
  notifySubscriptionCancelled,
  notifySubscriptionPayments,
} from "@/lib/subscription/subscription-payment-notice";
import { organizationSubscriptionHasBillingHold } from "@/lib/subscription/razorpay-refund-server";
import { hasActivePaidEntitlement } from "@/lib/subscription/trial";
import {
  evaluateCheckoutClaim,
  evaluateCreateOwnershipReclaim,
  evaluateSubscriptionActivationLink,
  isOpenProviderStatus,
  resolveProviderLookupForClaim,
  TERMINAL_CHECKOUT_ATTEMPT_STATUSES,
  TERMINAL_PROVIDER_STATUSES,
  UNCERTAIN_CHECKOUT_STATUS,
  type ProviderLookup,
} from "@/lib/subscription/checkout-claim";
import {
  maskProviderIdentifier,
  recordSubscriptionSecurityEventBestEffort,
  SUBSCRIPTION_SECURITY_EVENTS,
} from "@/lib/security/subscription-events";
import {
  canGrantOrphanCreate,
  checkoutRecoveryKind,
  correlateTrustedCheckoutAttempt,
  customerPendingCheckoutMessage,
  evaluateOrphanCreateRecovery,
  matchOrphanCheckoutSubscriptions,
  RAZORPAY_SUBSCRIPTION_LIST_MAX_PAGES,
  RAZORPAY_SUBSCRIPTION_LIST_PAGE_SIZE,
  razorpaySubscriptionLockKeys,
  type OrphanSearchResult,
} from "@/lib/subscription/checkout-recovery";
import { isUniqueViolation } from "@/lib/postgres/with-connection-retry";
import {
  isAlreadyCancelledRazorpayError,
  unusedCheckoutCancelDecision,
} from "@/lib/subscription/razorpay-checkout-failure";

const AWAITING_CHARGE_STATUSES = new Set(["created", "authenticated", "pending"]);

const PAID_PLAN_IDS = new Set<PlanId>(["starter", "professional"]);

function isPaidPlan(value: string): value is Extract<PlanId, "starter" | "professional"> {
  return PAID_PLAN_IDS.has(value as PlanId);
}

function paidPeriodEnd(subscription: RazorpaySubscriptionResponse): Date | null {
  const end = mapRazorpayPeriodDate(subscription.current_end);
  if (!end || end.getTime() <= Date.now()) return null;
  return end;
}

/** Paid access requires Razorpay status active and a period end still in the future. */
export function isBillableRazorpaySubscription(
  subscription: RazorpaySubscriptionResponse
): boolean {
  return subscription.status.toLowerCase() === "active" && paidPeriodEnd(subscription) !== null;
}

function mapLocalStatus(
  providerStatus: string,
  currentEnd?: Date,
  endedAt?: Date
): "active" | "past_due" | "canceled" | "incomplete" {
  if (providerStatus === "active") {
    if (!currentEnd || currentEnd.getTime() <= Date.now()) return "incomplete";
    return "active";
  }
  if (providerStatus === "authenticated") return "incomplete";
  if (providerStatus === "pending" || providerStatus === "halted" || providerStatus === "paused") {
    return "past_due";
  }
  if (
    TERMINAL_PROVIDER_STATUSES.has(providerStatus) &&
    currentEnd &&
    currentEnd.getTime() > Date.now() &&
    !endedAt
  ) {
    return "active";
  }
  if (TERMINAL_PROVIDER_STATUSES.has(providerStatus)) return "canceled";
  return "incomplete";
}

export async function getOrganizationSubscription(organizationId: string) {
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.organizationId, organizationId))
    .limit(1);
  return row ?? null;
}

export async function getSubscriptionForRazorpayId(subscriptionId: string) {
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.razorpaySubscriptionId, subscriptionId))
    .limit(1);
  return row ?? null;
}

async function readCheckoutAttemptForOrg(
  organizationId: string
): Promise<typeof subscriptionCheckoutAttempts.$inferSelect | null> {
  const [row] = await db
    .select()
    .from(subscriptionCheckoutAttempts)
    .where(eq(subscriptionCheckoutAttempts.organizationId, organizationId))
    .limit(1);
  return row ?? null;
}

async function lookupCheckoutProvider(
  providerSubscriptionId: string | null
): Promise<ProviderLookup> {
  const id = providerSubscriptionId?.trim();
  if (!id) return { kind: "none" };
  try {
    const subscription = await fetchRazorpaySubscription(id);
    const status = subscription.status;
    const normalized = status.toLowerCase();
    let hasPaidCharge = false;
    if (
      normalized === "authenticated" ||
      normalized === "pending" ||
      normalized === "halted" ||
      normalized === "paused" ||
      normalized === "active"
    ) {
      const invoices = await fetchRazorpaySubscriptionInvoices(id);
      hasPaidCharge = invoices.some(
        (invoice) => invoice.status?.toLowerCase() === "paid" && Boolean(invoice.payment_id)
      );
    }
    return { kind: "found", status, hasPaidCharge };
  } catch {
    return { kind: "unreachable" };
  }
}

async function searchOrphanCheckoutSubscriptions(input: {
  issuedAt: Date;
}): Promise<OrphanSearchResult> {
  const from = Math.floor(input.issuedAt.getTime() / 1000) - 120;
  const to = Math.floor(Date.now() / 1000) + 60;
  const items: RazorpaySubscriptionResponse[] = [];
  try {
    for (let page = 0; page < RAZORPAY_SUBSCRIPTION_LIST_MAX_PAGES; page += 1) {
      const listed = await listRazorpaySubscriptions({
        from,
        to,
        count: RAZORPAY_SUBSCRIPTION_LIST_PAGE_SIZE,
        skip: page * RAZORPAY_SUBSCRIPTION_LIST_PAGE_SIZE,
      });
      items.push(...listed.items);
      if (listed.complete) {
        return { kind: "complete", items };
      }
    }
    return { kind: "incomplete", items };
  } catch (error) {
    console.error("[razorpay checkout] orphan subscription search failed", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return { kind: "failed" };
  }
}

async function recoverOrphanCheckoutAttempt(
  attempt: typeof subscriptionCheckoutAttempts.$inferSelect
): Promise<
  | { kind: "recovered"; subscription: RazorpaySubscriptionResponse }
  | { kind: "wait"; reason: "unverified" | "processing" }
  | { kind: "create" }
> {
  const search = await searchOrphanCheckoutSubscriptions({
    issuedAt: attempt.updatedAt,
  });
  const items = search.kind === "failed" ? [] : search.items;
  const matches = matchOrphanCheckoutSubscriptions({
    attemptId: attempt.id,
    organizationId: attempt.organizationId,
    planId: attempt.planId,
    requestId: attempt.requestId,
    items,
  });
  const decision = evaluateOrphanCreateRecovery({
    search,
    matches,
    attemptAgeMs: Date.now() - attempt.updatedAt.getTime(),
  });
  if (decision.action === "wait") {
    console.error("[razorpay checkout] orphan recovery waiting", {
      organizationId: attempt.organizationId,
      attemptId: attempt.id,
      reason: decision.reason,
      matchCount: matches.length,
    });
    return {
      kind: "wait",
      reason: decision.reason === "unverified" ? "unverified" : "processing",
    };
  }
  if (decision.action === "create") {
    if (!canGrantOrphanCreate(attempt.status, attempt.providerStatus)) {
      return { kind: "wait", reason: "unverified" };
    }
    return { kind: "create" };
  }
  try {
    const subscription = await fetchRazorpaySubscription(decision.subscriptionId);
    return { kind: "recovered", subscription };
  } catch (error) {
    console.error("[razorpay checkout] orphan subscription fetch failed", {
      organizationId: attempt.organizationId,
      subscriptionId: decision.subscriptionId,
      error: error instanceof Error ? error.message : "unknown",
    });
    return { kind: "wait", reason: "unverified" };
  }
}

export async function claimSubscriptionCheckoutAttempt({
  organizationId,
  requestId,
  planId,
  allowOrphanRecovery = true,
}: {
  organizationId: string;
  requestId: string;
  planId: Extract<PlanId, "starter" | "professional">;
  allowOrphanRecovery?: boolean;
}) {
  const peeked = await readCheckoutAttemptForOrg(organizationId);
  const provider = await lookupCheckoutProvider(
    peeked?.providerSubscriptionId ?? null
  );

  const claimed = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${organizationId}))`
    );

    const [existing] = await tx
      .select()
      .from(subscriptionCheckoutAttempts)
      .where(eq(subscriptionCheckoutAttempts.organizationId, organizationId))
      .limit(1);

    const providerForRow = resolveProviderLookupForClaim({
      lockedProviderId: existing?.providerSubscriptionId,
      peekedProviderId: peeked?.providerSubscriptionId,
      lookup: provider,
    });

    const decision = evaluateCheckoutClaim({
      existing: existing
        ? {
            requestId: existing.requestId,
            planId: existing.planId,
            status: existing.status,
            providerSubscriptionId: existing.providerSubscriptionId,
            providerStatus: existing.providerStatus,
            updatedAt: existing.updatedAt,
          }
        : null,
      requestId,
      planId,
      now: Date.now(),
      provider: providerForRow,
    });

    if (decision.action === "scheduled" && existing) {
      return { kind: "scheduled" as const, attempt: existing };
    }
    if (decision.action === "reuse" && existing) {
      const [updated] = await tx
        .update(subscriptionCheckoutAttempts)
        .set({
          requestId,
          status: "pending",
          providerStatus: "created",
          updatedAt: new Date(),
        })
        .where(eq(subscriptionCheckoutAttempts.id, existing.id))
        .returning();
      return { kind: "reuse" as const, attempt: updated ?? existing };
    }
    if (decision.action === "already_active" && existing) {
      return { kind: "already_active" as const, attempt: existing };
    }
    if (decision.action === "recover_orphan" && existing) {
      return { kind: "recover_orphan" as const, attempt: existing };
    }
    if (decision.action === "conflict" && existing) {
      return {
        kind: "conflict" as const,
        attempt: existing,
        reason: decision.reason,
      };
    }

    const cancelProviderId =
      decision.action === "replace" ? decision.cancelProviderId : undefined;

    if (existing) {
      const [updated] = await tx
        .update(subscriptionCheckoutAttempts)
        .set({
          requestId,
          planId,
          status: "creating",
          providerSubscriptionId: null,
          providerStatus: null,
          updatedAt: new Date(),
        })
        .where(eq(subscriptionCheckoutAttempts.id, existing.id))
        .returning();
      return {
        kind: "claimed" as const,
        attempt: updated,
        cancelProviderId,
      };
    }

    const [created] = await tx
      .insert(subscriptionCheckoutAttempts)
      .values({ organizationId, requestId, planId, status: "creating" })
      .returning();
    return { kind: "claimed" as const, attempt: created, cancelProviderId };
  });

  if (claimed.kind === "recover_orphan") {
    if (!allowOrphanRecovery) {
      return {
        kind: "conflict" as const,
        attempt: claimed.attempt,
        reason: "unverified" as const,
      };
    }
    const recovery = await recoverOrphanCheckoutAttempt(claimed.attempt);
    if (recovery.kind === "wait") {
      return {
        kind: "conflict" as const,
        attempt: claimed.attempt,
        reason: recovery.reason,
      };
    }
    if (recovery.kind === "recovered") {
      await markSubscriptionCheckoutCreated({
        attemptId: claimed.attempt.id,
        subscription: recovery.subscription,
      });
      return claimSubscriptionCheckoutAttempt({
        organizationId,
        requestId,
        planId,
        allowOrphanRecovery: false,
      });
    }
    const reclaimed = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${organizationId}))`
      );
      const [existing] = await tx
        .select()
        .from(subscriptionCheckoutAttempts)
        .where(eq(subscriptionCheckoutAttempts.organizationId, organizationId))
        .limit(1);
      const ownership = evaluateCreateOwnershipReclaim({
        existing: existing
          ? {
              requestId: existing.requestId,
              planId: existing.planId,
              status: existing.status,
              providerSubscriptionId: existing.providerSubscriptionId,
              providerStatus: existing.providerStatus,
              updatedAt: existing.updatedAt,
            }
          : null,
        now: Date.now(),
      });
      if (ownership.action === "has_provider" && existing) {
        return { kind: "has_provider" as const, attempt: existing };
      }
      if (ownership.action === "conflict") {
        return {
          kind: "conflict" as const,
          attempt: existing ?? claimed.attempt,
          reason: ownership.reason,
        };
      }
      if (!existing) {
        const [inserted] = await tx
          .insert(subscriptionCheckoutAttempts)
          .values({ organizationId, requestId, planId, status: "creating" })
          .returning();
        return { kind: "claimed" as const, attempt: inserted };
      }
      const [updated] = await tx
        .update(subscriptionCheckoutAttempts)
        .set({
          requestId,
          planId,
          status: "creating",
          providerSubscriptionId: null,
          providerStatus: null,
          updatedAt: new Date(),
        })
        .where(eq(subscriptionCheckoutAttempts.id, existing.id))
        .returning();
      return { kind: "claimed" as const, attempt: updated ?? existing };
    });
    if (reclaimed.kind === "has_provider") {
      return claimSubscriptionCheckoutAttempt({
        organizationId,
        requestId,
        planId,
        allowOrphanRecovery: false,
      });
    }
    if (reclaimed.kind === "conflict") {
      return reclaimed;
    }
    return {
      kind: "claimed" as const,
      attempt: reclaimed.attempt,
      cancelProviderId: undefined,
    };
  }

  if (
    claimed.kind === "claimed" &&
    claimed.cancelProviderId &&
    claimed.cancelProviderId !== claimed.attempt.providerSubscriptionId
  ) {
    await cancelCheckoutSubscriptionIfUnlinked(
      organizationId,
      claimed.cancelProviderId
    );
  }

  return claimed;
}

export async function markSubscriptionCheckoutCreated({
  attemptId,
  subscription,
}: {
  attemptId: string;
  subscription: RazorpaySubscriptionResponse;
}) {
  const [attempt] = await db
    .update(subscriptionCheckoutAttempts)
    .set({
      status: TERMINAL_PROVIDER_STATUSES.has(subscription.status.toLowerCase())
        ? "failed"
        : "pending",
      providerSubscriptionId: subscription.id,
      providerStatus: subscription.status,
      updatedAt: new Date(),
    })
    .where(eq(subscriptionCheckoutAttempts.id, attemptId))
    .returning();
  return attempt ?? null;
}

export async function persistOrRollbackCreatedCheckout({
  organizationId,
  attemptId,
  subscription,
}: {
  organizationId: string;
  attemptId: string;
  subscription: RazorpaySubscriptionResponse;
}): Promise<{ persisted: boolean }> {
  try {
    const persisted = await markSubscriptionCheckoutCreated({
      attemptId,
      subscription,
    });
    if (persisted?.providerSubscriptionId) return { persisted: true };
  } catch (error) {
    console.error("[razorpay checkout] persist created subscription failed", {
      organizationId,
      attemptId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }

  let live: RazorpaySubscriptionResponse | null = null;
  try {
    live = await fetchRazorpaySubscription(subscription.id);
  } catch (error) {
    console.error("[razorpay checkout] rollback status lookup failed", {
      organizationId,
      subscriptionId: subscription.id,
      error: error instanceof Error ? error.message : "unknown",
    });
  }

  if (live) {
    try {
      const persisted = await markSubscriptionCheckoutCreated({
        attemptId,
        subscription: live,
      });
      if (persisted?.providerSubscriptionId) return { persisted: true };
    } catch (error) {
      console.error("[razorpay checkout] persist retry failed", {
        organizationId,
        attemptId,
        error: error instanceof Error ? error.message : "unknown",
      });
    }
  }

  await cancelCheckoutSubscriptionIfUnlinked(organizationId, subscription.id);
  await markSubscriptionCheckoutUncertain(attemptId);
  return { persisted: false };
}

/**
 * Razorpay POST /v1/subscriptions has no documented idempotency key.
 * notes.checkoutAttemptId and requestId are correlation only.
 * Recording uncertain before the POST means a crash after this write and
 * before Razorpay accepts the request is indistinguishable from a crash
 * after Razorpay created the subscription. Both stay protected: recovery
 * may attach a live subscription only by exact checkoutAttemptId, and a
 * later request must not create another subscription.
 */
export async function confirmCheckoutCreateAllowed({
  organizationId,
  planId,
  billingInterval,
}: {
  organizationId: string;
  planId: Extract<PlanId, "starter" | "professional">;
  billingInterval: "monthly" | "yearly";
}): Promise<
  | {
      kind: "allow";
      startAt?: number;
      existingRazorpayId: string | null;
    }
  | { kind: "refuse"; status: 409 | 503; error: string }
> {
  return withOrganizationCheckoutLock(organizationId, async () => {
    const current = await getOrganizationSubscription(organizationId);
    const existingRazorpayId = current?.razorpaySubscriptionId?.trim() || null;
    const openBilling = await resolveOpenRazorpayBilling(current);
    if (openBilling.kind === "unreachable") {
      return {
        kind: "refuse" as const,
        status: 503 as const,
        error:
          "Unable to confirm the current subscription with the payment provider. Try again shortly.",
      };
    }
    if (openBilling.kind !== "open") {
      return { kind: "allow" as const, existingRazorpayId };
    }
    if (
      current?.planId === planId &&
      (current.billingInterval ?? "monthly") === billingInterval
    ) {
      return {
        kind: "refuse" as const,
        status: 409 as const,
        error: "A subscription for this plan already exists.",
      };
    }
    if (openBilling.status !== "active") {
      return {
        kind: "refuse" as const,
        status: 409 as const,
        error:
          "An existing subscription needs attention before starting another.",
      };
    }
    const deferred = deferredSubscriptionStart(current?.currentPeriodEnd ?? null);
    if (deferred === "too_soon") {
      return {
        kind: "refuse" as const,
        status: 409 as const,
        error:
          "This card subscription cannot change plans immediately. Try again after the current period ends.",
      };
    }
    if (!deferred || !existingRazorpayId) {
      return {
        kind: "refuse" as const,
        status: 409 as const,
        error:
          "An existing subscription needs attention before starting another.",
      };
    }
    return {
      kind: "allow" as const,
      startAt: deferred,
      existingRazorpayId,
    };
  });
}

export async function markCheckoutCreateIssued({
  organizationId,
  attemptId,
  requestId,
  expectedExistingRazorpayId,
}: {
  organizationId: string;
  attemptId: string;
  requestId: string;
  expectedExistingRazorpayId?: string | null;
}): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${organizationId}))`
    );
    const [existing] = await tx
      .select()
      .from(subscriptionCheckoutAttempts)
      .where(eq(subscriptionCheckoutAttempts.id, attemptId))
      .limit(1);
    if (!existing || existing.organizationId !== organizationId) return false;
    if (existing.providerSubscriptionId) return false;
    if (existing.requestId !== requestId) return false;
    if (existing.status !== "creating") {
      return false;
    }
    const [current] = await tx
      .select({
        razorpaySubscriptionId: subscriptions.razorpaySubscriptionId,
      })
      .from(subscriptions)
      .where(eq(subscriptions.organizationId, organizationId))
      .limit(1);
    const currentRazorpayId = current?.razorpaySubscriptionId?.trim() || null;
    const expectedRazorpayId = expectedExistingRazorpayId?.trim() || null;
    if (
      expectedExistingRazorpayId !== undefined &&
      currentRazorpayId !== expectedRazorpayId
    ) {
      return false;
    }
    const [updated] = await tx
      .update(subscriptionCheckoutAttempts)
      .set({
        status: UNCERTAIN_CHECKOUT_STATUS,
        providerStatus: UNCERTAIN_CHECKOUT_STATUS,
        updatedAt: new Date(),
      })
      .where(eq(subscriptionCheckoutAttempts.id, attemptId))
      .returning({ id: subscriptionCheckoutAttempts.id });
    return Boolean(updated);
  });
}

export async function markSubscriptionCheckoutUncertain(attemptId: string) {
  await db
    .update(subscriptionCheckoutAttempts)
    .set({
      status: UNCERTAIN_CHECKOUT_STATUS,
      providerStatus: UNCERTAIN_CHECKOUT_STATUS,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(subscriptionCheckoutAttempts.id, attemptId),
        sql`${subscriptionCheckoutAttempts.providerSubscriptionId} is null`
      )
    );
}

export async function markSubscriptionCheckoutFailed(attemptId: string) {
  const [existing] = await db
    .select({
      providerSubscriptionId: subscriptionCheckoutAttempts.providerSubscriptionId,
      status: subscriptionCheckoutAttempts.status,
    })
    .from(subscriptionCheckoutAttempts)
    .where(eq(subscriptionCheckoutAttempts.id, attemptId))
    .limit(1);
  if (!existing) return;
  if (existing.providerSubscriptionId) {
    await markSubscriptionCheckoutUncertain(attemptId);
    return;
  }
  await db
    .update(subscriptionCheckoutAttempts)
    .set({
      status: "failed",
      providerStatus: "create_rejected",
      updatedAt: new Date(),
    })
    .where(eq(subscriptionCheckoutAttempts.id, attemptId));
}

export async function cancelCheckoutSubscriptionIfUnlinked(
  organizationId: string,
  subscriptionId: string
) {
  const current = await getOrganizationSubscription(organizationId);
  let providerStatus: string | null = null;
  try {
    const fetched = await fetchRazorpaySubscription(subscriptionId);
    providerStatus = fetched.status;
  } catch (error) {
    console.error("[razorpay checkout] unused subscription status lookup failed", {
      organizationId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }

  if (!providerStatus) return;

  const decision = unusedCheckoutCancelDecision({
    localSubscriptionId: current?.razorpaySubscriptionId,
    targetSubscriptionId: subscriptionId,
    providerStatus,
  });
  if (decision !== "cancel") {
    console.error("[razorpay checkout] unused subscription cancel skipped", {
      organizationId,
      subscriptionId,
      decision,
      providerStatus,
    });
    return;
  }

  try {
    await cancelRazorpaySubscription(subscriptionId, { atCycleEnd: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    if (isAlreadyCancelledRazorpayError(message)) return;
    console.error("[razorpay checkout] unused subscription cancel failed", {
      organizationId,
      error: message,
    });
  }
}

export async function abandonSubscriptionCheckoutAttempt({
  organizationId,
  subscriptionId,
}: {
  organizationId: string;
  subscriptionId: string;
}): Promise<boolean> {
  const outcome = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${organizationId}))`
    );

    const [attempt] = await tx
      .select({
        id: subscriptionCheckoutAttempts.id,
        providerSubscriptionId: subscriptionCheckoutAttempts.providerSubscriptionId,
        status: subscriptionCheckoutAttempts.status,
      })
      .from(subscriptionCheckoutAttempts)
      .where(eq(subscriptionCheckoutAttempts.organizationId, organizationId))
      .limit(1);

    if (!attempt) return "done" as const;
    if (attempt.providerSubscriptionId !== subscriptionId) return "ignored" as const;
    if (TERMINAL_CHECKOUT_ATTEMPT_STATUSES.has(attempt.status.toLowerCase())) {
      return "done" as const;
    }
    if (
      attempt.status !== "creating" &&
      attempt.status !== "pending" &&
      attempt.status !== UNCERTAIN_CHECKOUT_STATUS
    ) {
      return "done" as const;
    }

    const updated = await tx
      .update(subscriptionCheckoutAttempts)
      .set({
        status: "abandoned",
        providerStatus: "cancelled",
        updatedAt: new Date(),
      })
      .where(eq(subscriptionCheckoutAttempts.id, attempt.id))
      .returning({ id: subscriptionCheckoutAttempts.id });

    return updated.length > 0 ? ("cancel" as const) : ("done" as const);
  });
  if (outcome === "cancel") {
    await cancelCheckoutSubscriptionIfUnlinked(organizationId, subscriptionId);
  }
  return outcome !== "ignored";
}

export async function failSubscriptionCheckoutAttempt({
  organizationId,
  subscriptionId,
}: {
  organizationId: string;
  subscriptionId: string;
}): Promise<boolean> {
  const outcome = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${organizationId}))`
    );

    const [attempt] = await tx
      .select({
        id: subscriptionCheckoutAttempts.id,
        providerSubscriptionId: subscriptionCheckoutAttempts.providerSubscriptionId,
        status: subscriptionCheckoutAttempts.status,
      })
      .from(subscriptionCheckoutAttempts)
      .where(eq(subscriptionCheckoutAttempts.organizationId, organizationId))
      .limit(1);

    if (!attempt) return "done" as const;
    if (attempt.providerSubscriptionId !== subscriptionId) return "ignored" as const;
    if (TERMINAL_CHECKOUT_ATTEMPT_STATUSES.has(attempt.status.toLowerCase())) {
      return "done" as const;
    }
    if (
      attempt.status !== "creating" &&
      attempt.status !== "pending" &&
      attempt.status !== UNCERTAIN_CHECKOUT_STATUS
    ) {
      return "done" as const;
    }

    const updated = await tx
      .update(subscriptionCheckoutAttempts)
      .set({
        status: "failed",
        providerStatus: "cancelled",
        updatedAt: new Date(),
      })
      .where(eq(subscriptionCheckoutAttempts.id, attempt.id))
      .returning({ id: subscriptionCheckoutAttempts.id });

    return updated.length > 0 ? ("cancel" as const) : ("done" as const);
  });
  if (outcome === "cancel") {
    await cancelCheckoutSubscriptionIfUnlinked(organizationId, subscriptionId);
  }
  return outcome !== "ignored";
}

export async function failSubscriptionCheckoutByProviderId(
  subscriptionId: string
): Promise<boolean> {
  return withRazorpaySubscriptionLock(subscriptionId, () =>
    failSubscriptionCheckoutByProviderIdUnlocked(subscriptionId)
  );
}

async function failSubscriptionCheckoutByProviderIdUnlocked(
  subscriptionId: string
): Promise<boolean> {
  const live = await loadTrustedRazorpaySubscription(subscriptionId);
  const confirmed = await confirmedSubscription(live, { requireInvoices: true });
  if (grantsPaidAccess(confirmed.subscription, confirmed.hasPaidCharge)) {
    await applyRazorpaySubscriptionEventUnlocked(live, "subscription.charged");
    return false;
  }
  const liveStatus = live.status.toLowerCase();
  if (
    liveStatus === "active" ||
    liveStatus === "authenticated" ||
    liveStatus === "pending" ||
    liveStatus === "halted" ||
    liveStatus === "paused"
  ) {
    const row = await getSubscriptionForRazorpayId(subscriptionId);
    if (row) {
      await applyRazorpaySubscriptionEventUnlocked(live, "payment.failed");
    }
    return false;
  }
  const attempt = await getCheckoutAttemptForSubscription(subscriptionId);
  if (!attempt) return false;
  return failSubscriptionCheckoutAttempt({
    organizationId: attempt.organizationId,
    subscriptionId,
  });
}

async function getCheckoutAttemptForSubscription(subscriptionId: string) {
  const [row] = await db
    .select()
    .from(subscriptionCheckoutAttempts)
    .where(eq(subscriptionCheckoutAttempts.providerSubscriptionId, subscriptionId))
    .limit(1);
  return row ?? null;
}

async function getOrganizationCheckoutAttempt(organizationId: string) {
  const [row] = await db
    .select()
    .from(subscriptionCheckoutAttempts)
    .where(eq(subscriptionCheckoutAttempts.organizationId, organizationId))
    .limit(1);
  return row ?? null;
}

async function resolveTrustedCheckoutAttempt(
  subscription: RazorpaySubscriptionResponse
) {
  const attemptByProviderId = await getCheckoutAttemptForSubscription(subscription.id);
  const notesOrganizationId = subscription.notes?.organizationId?.trim() || "";
  const organizationAttempt =
    !attemptByProviderId && notesOrganizationId
      ? await getOrganizationCheckoutAttempt(notesOrganizationId)
      : null;
  const correlation = correlateTrustedCheckoutAttempt({
    liveSubscriptionId: subscription.id,
    notes: subscription.notes,
    attemptByProviderId,
    organizationAttempt,
  });
  if (correlation.kind !== "matched") return null;
  const attempt = attemptByProviderId ?? organizationAttempt;
  if (!attempt) return null;
  if (
    subscription.notes?.organizationId &&
    subscription.notes.organizationId !== attempt.organizationId
  ) {
    return null;
  }
  if (
    !attemptByProviderId &&
    subscription.notes?.checkoutAttemptId &&
    subscription.notes.checkoutAttemptId !== attempt.id
  ) {
    return null;
  }
  return attempt;
}

async function billingIntervalForPlan(planId: string) {
  const id = planId.trim();
  if (!id) {
    throw new Error("Unable to determine billing interval: Razorpay plan id is missing.");
  }
  const plan = await fetchRazorpayPlan(id);
  const period = plan.period?.trim();
  if (!period) {
    throw new Error("Unable to determine billing interval: Razorpay plan period is missing.");
  }
  return billingIntervalFromPeriod(period);
}

async function confirmedSubscription(
  subscription: RazorpaySubscriptionResponse,
  options?: { requireInvoices?: boolean }
): Promise<{
  subscription: RazorpaySubscriptionResponse;
  hasPaidCharge: boolean;
  invoices: RazorpayInvoiceResponse[];
}> {
  let invoices: RazorpayInvoiceResponse[] = [];
  try {
    invoices = await fetchRazorpaySubscriptionInvoices(subscription.id);
  } catch (error) {
    console.error("[razorpay invoices]", error instanceof Error ? error.message : "unknown");
    if (options?.requireInvoices) {
      throw new Error("Unable to confirm the subscription with Razorpay.");
    }
  }
  const paidInvoices = invoices.filter(
    (invoice) => invoice.status?.toLowerCase() === "paid" && Boolean(invoice.payment_id)
  );
  const hasPaidCharge = paidInvoices.length > 0;
  if (isBillableRazorpaySubscription(subscription) || !hasPaidCharge) {
    return { subscription, hasPaidCharge, invoices: paidInvoices };
  }
  const paidAt =
    mapRazorpayPeriodDate(paidInvoices[0]?.paid_at) ?? new Date();
  const start = mapRazorpayPeriodDate(subscription.current_start) ?? paidAt;
  let end = mapRazorpayPeriodDate(subscription.current_end);
  if (!end) {
    const plan = await fetchRazorpayPlan(subscription.plan_id);
    end = periodEndFromPlan(start, plan.period, plan.interval);
  }
  return {
    hasPaidCharge,
    invoices: paidInvoices,
    subscription: {
      ...subscription,
      current_start: Math.floor(start.getTime() / 1000),
      current_end: Math.floor(end.getTime() / 1000),
    },
  };
}

function grantsPaidAccess(
  subscription: RazorpaySubscriptionResponse,
  hasPaidCharge: boolean
): boolean {
  return chargeConfirmsPaidAccess({
    status: subscription.status,
    currentEnd: mapRazorpayPeriodDate(subscription.current_end) ?? null,
    hasPaidCharge: hasPaidCharge || isBillableRazorpaySubscription(subscription),
  });
}

async function withOrganizationCheckoutLock<T>(
  organizationId: string,
  work: () => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [organizationId]);
    return await work();
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock(hashtext($1))", [organizationId]);
    } finally {
      client.release();
    }
  }
}

export async function cancelOrganizationRazorpaySubscription(
  organizationId: string
): Promise<RazorpaySubscriptionResponse> {
  return withOrganizationCheckoutLock(organizationId, async () => {
    const current = await getOrganizationSubscription(organizationId);
    const currentRazorpayId = current?.razorpaySubscriptionId?.trim() || null;
    if (!currentRazorpayId) {
      throw new Error("No Razorpay subscription found.");
    }

    const [scheduled] = await db
      .select({
        id: subscriptionCheckoutAttempts.id,
        providerSubscriptionId: subscriptionCheckoutAttempts.providerSubscriptionId,
        status: subscriptionCheckoutAttempts.status,
      })
      .from(subscriptionCheckoutAttempts)
      .where(eq(subscriptionCheckoutAttempts.organizationId, organizationId))
      .limit(1);
    if (
      scheduled?.status === "scheduled" &&
      scheduled.providerSubscriptionId &&
      scheduled.providerSubscriptionId !== currentRazorpayId
    ) {
      let scheduledStatus: string | null = null;
      try {
        scheduledStatus = (
          await fetchRazorpaySubscription(scheduled.providerSubscriptionId)
        ).status;
      } catch (error) {
        console.error("[razorpay cancel] scheduled status lookup failed", {
          organizationId,
          error: error instanceof Error ? error.message : "unknown",
        });
      }
      const scheduledDecision = unusedCheckoutCancelDecision({
        localSubscriptionId: currentRazorpayId,
        targetSubscriptionId: scheduled.providerSubscriptionId,
        providerStatus: scheduledStatus,
      });
      if (scheduledDecision === "cancel") {
        await cancelRazorpaySubscription(scheduled.providerSubscriptionId, {
          atCycleEnd: false,
        });
        await db
          .update(subscriptionCheckoutAttempts)
          .set({ status: "cancelled", updatedAt: new Date() })
          .where(eq(subscriptionCheckoutAttempts.id, scheduled.id));
      }
    }

    const latest = await getOrganizationSubscription(organizationId);
    const latestRazorpayId = latest?.razorpaySubscriptionId?.trim() || null;
    if (!latestRazorpayId) {
      throw new Error("No Razorpay subscription found.");
    }
    const subscription = await cancelRazorpaySubscription(latestRazorpayId);
    await applyRazorpaySubscriptionEvent(subscription, "subscription.cancelled", {
      cancelAtPeriodEnd: true,
    });
    return subscription;
  });
}

async function activateCheckoutAttempt({
  attempt,
  subscription,
  hasPaidCharge,
  invoices,
}: {
  attempt: typeof subscriptionCheckoutAttempts.$inferSelect;
  subscription: RazorpaySubscriptionResponse;
  hasPaidCharge: boolean;
  invoices: RazorpayInvoiceResponse[];
}) {
  if (!grantsPaidAccess(subscription, hasPaidCharge)) {
    throw new Error("Subscription is not in a paid state.");
  }
  const interval = await billingIntervalForPlan(subscription.plan_id);
  try {
    await withOrganizationCheckoutLock(attempt.organizationId, async () => {
      const current = await getOrganizationSubscription(attempt.organizationId);
      const existingId = current?.razorpaySubscriptionId?.trim() || null;
      let existingLookup:
        | { kind: "none" }
        | { kind: "unreachable" }
        | { kind: "found"; status: string } = { kind: "none" };
      if (existingId && existingId !== subscription.id) {
        try {
          const liveExisting = await fetchRazorpaySubscription(existingId);
          existingLookup = { kind: "found", status: liveExisting.status };
        } catch (error) {
          console.error("[razorpay checkout] existing subscription lookup failed", {
            organizationId: attempt.organizationId,
            error: error instanceof Error ? error.message : "unknown",
          });
          existingLookup = { kind: "unreachable" };
        }
      }
      const linkDecision = evaluateSubscriptionActivationLink({
        existingRazorpayId: existingId,
        incomingRazorpayId: subscription.id,
        existingLookup,
        attemptStatus: attempt.status,
      });
      if (linkDecision.action === "conflict") {
        throw new Error(
          "An existing subscription needs attention before starting another."
        );
      }
      await db
        .update(subscriptions)
        .set({
          planId: attempt.planId,
          status: "active",
          billingInterval: interval,
          provider: "razorpay",
          providerStatus: subscription.status,
          razorpaySubscriptionId: subscription.id,
          razorpayPlanId: subscription.plan_id,
          razorpayCustomerId: subscription.customer_id || undefined,
          currentPeriodStart: mapRazorpayPeriodDate(subscription.current_start),
          currentPeriodEnd: mapRazorpayPeriodDate(subscription.current_end),
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.organizationId, attempt.organizationId));
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const linked = await getSubscriptionForRazorpayId(subscription.id);
    if (!linked || linked.organizationId !== attempt.organizationId) {
      throw new Error("A subscription for this plan already exists.");
    }
  }
  await db
    .delete(subscriptionCheckoutAttempts)
    .where(eq(subscriptionCheckoutAttempts.id, attempt.id));
  await recordPaidRazorpayInvoices({
    organizationId: attempt.organizationId,
    planId: attempt.planId,
    subscriptionId: subscription.id,
    invoices,
    periodStart: mapRazorpayPeriodDate(subscription.current_start),
    periodEnd: mapRazorpayPeriodDate(subscription.current_end),
  });
  await recordSubscriptionSecurityEventBestEffort({
    eventType: SUBSCRIPTION_SECURITY_EVENTS.activated,
    category: "subscription",
    severity: "important",
    outcome: "success",
    actor: { kind: "system", systemActor: "system.job" },
    organizationId: attempt.organizationId,
    entityType: "subscription",
    entityId: attempt.organizationId,
    metadata: {
      checkoutAttemptId: attempt.id,
      razorpaySubscriptionId: maskProviderIdentifier(subscription.id),
      planId: attempt.planId,
      billingInterval: interval,
      subscriptionState: "active",
      entitlementResult: "granted",
    },
    once: false,
  });
  await recordSubscriptionSecurityEventBestEffort({
    eventType: SUBSCRIPTION_SECURITY_EVENTS.entitlementChanged,
    category: "subscription",
    severity: "important",
    outcome: "success",
    actor: { kind: "system", systemActor: "system.job" },
    organizationId: attempt.organizationId,
    entityType: "subscription",
    entityId: attempt.organizationId,
    metadata: {
      razorpaySubscriptionId: maskProviderIdentifier(subscription.id),
      entitlementResult: "granted",
      subscriptionState: "active",
    },
  });
  await notifySubscriptionPayments({
    organizationId: attempt.organizationId,
    invoices,
    planId: attempt.planId,
    billingInterval: interval,
    subscriptionId: subscription.id,
    status: "active",
    nextBillingDate: mapRazorpayPeriodDate(subscription.current_end),
    initialActivation: true,
  });
}

export function hasOpenRazorpaySubscription(
  row: Awaited<ReturnType<typeof getOrganizationSubscription>>
): boolean {
  if (!row?.razorpaySubscriptionId) return false;
  return row.status === "active" || row.status === "past_due";
}

export async function resolveOpenRazorpayBilling(
  row: Awaited<ReturnType<typeof getOrganizationSubscription>>
): Promise<
  | { kind: "none" }
  | { kind: "unreachable" }
  | { kind: "terminal"; status: string }
  | { kind: "open"; status: string; subscription: RazorpaySubscriptionResponse }
> {
  const subscriptionId = row?.razorpaySubscriptionId?.trim();
  if (!subscriptionId) return { kind: "none" };
  try {
    const subscription = await fetchRazorpaySubscription(subscriptionId);
    const status = subscription.status.toLowerCase();
    if (isOpenProviderStatus(status)) {
      return { kind: "open", status, subscription };
    }
    return { kind: "terminal", status };
  } catch (error) {
    console.error("[razorpay billing] open subscription lookup failed", {
      organizationId: row?.organizationId,
      error: error instanceof Error ? error.message : "unknown",
    });
    return { kind: "unreachable" };
  }
}

export async function persistRazorpayCustomerId({
  organizationId,
  customerId,
}: {
  organizationId: string;
  customerId: string;
}) {
  const trimmed = customerId.trim();
  if (!trimmed) return;
  await db
    .update(subscriptions)
    .set({
      provider: "razorpay",
      razorpayCustomerId: trimmed,
      updatedAt: new Date(),
    })
    .where(eq(subscriptions.organizationId, organizationId));
}

function assertCheckoutPlan(
  subscription: RazorpaySubscriptionResponse,
  planId: Extract<PlanId, "starter" | "professional">
) {
  if (
    !subscription.plan_id ||
    getPlanIdFromRazorpayPlanId(subscription.plan_id) !== planId
  ) {
    throw new Error("Subscription plan does not match the checkout.");
  }
}

async function fetchUntilSettled(
  subscriptionId: string,
  planId: Extract<PlanId, "starter" | "professional">
): Promise<RazorpaySubscriptionResponse> {
  let last: RazorpaySubscriptionResponse | null = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const fetched = await fetchRazorpaySubscription(subscriptionId);
    last = {
      ...fetched,
      plan_id: fetched.plan_id,
    };
    const confirmed = await confirmedSubscription(last);
    if (grantsPaidAccess(confirmed.subscription, confirmed.hasPaidCharge)) {
      return confirmed.subscription;
    }
    if (TERMINAL_PROVIDER_STATUSES.has(last.status.toLowerCase())) return last;
    if (attempt < 5) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  if (!last) throw new Error("Unable to confirm the subscription with Razorpay.");
  return last;
}

export async function markRazorpayCheckoutAuthorized({
  organizationId,
  subscriptionId,
}: {
  organizationId: string;
  subscriptionId: string;
}): Promise<"active" | "scheduled"> {
  return withRazorpaySubscriptionLock(subscriptionId, () =>
    markRazorpayCheckoutAuthorizedUnlocked({ organizationId, subscriptionId })
  );
}

async function markRazorpayCheckoutAuthorizedUnlocked({
  organizationId,
  subscriptionId,
}: {
  organizationId: string;
  subscriptionId: string;
}): Promise<"active" | "scheduled"> {
  const current = await getOrganizationSubscription(organizationId);
  if (
    current?.razorpaySubscriptionId === subscriptionId &&
    current.status === "active"
  ) {
    return "active";
  }

  let attempt = await getCheckoutAttemptForSubscription(subscriptionId);
  if (!attempt) {
    const live = await loadTrustedRazorpaySubscription(subscriptionId);
    const correlated = await resolveTrustedCheckoutAttempt(live);
    if (correlated && correlated.organizationId === organizationId) {
      await db
        .update(subscriptionCheckoutAttempts)
        .set({
          providerSubscriptionId: live.id,
          providerStatus: live.status,
          status:
            correlated.status === "scheduled" ? "scheduled" : "pending",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(subscriptionCheckoutAttempts.id, correlated.id),
            eq(subscriptionCheckoutAttempts.organizationId, organizationId)
          )
        );
      attempt = {
        ...correlated,
        providerSubscriptionId: live.id,
        providerStatus: live.status,
      };
    }
  }
  if (!attempt || attempt.organizationId !== organizationId) {
    throw new Error("Subscription checkout attempt not found.");
  }
  if (!isPaidPlan(attempt.planId)) {
    throw new Error("Subscription checkout attempt not found.");
  }

  let subscription: RazorpaySubscriptionResponse;
  try {
    subscription = await fetchUntilSettled(subscriptionId, attempt.planId);
  } catch (error) {
    console.error("[razorpay checkout authorize] subscription fetch failed", {
      organizationId,
      error: error instanceof Error ? error.message : "unknown",
    });
    throw new Error("Unable to confirm the subscription with Razorpay.");
  }

  assertCheckoutPlan(subscription, attempt.planId);
  const startsAt = mapRazorpayPeriodDate(subscription.start_at);
  if (startsAt && startsAt.getTime() > Date.now()) {
    await db
      .update(subscriptionCheckoutAttempts)
      .set({
        status: "scheduled",
        providerSubscriptionId: subscription.id,
        providerStatus: subscription.status,
        updatedAt: new Date(),
      })
      .where(eq(subscriptionCheckoutAttempts.id, attempt.id));
    if (
      current?.razorpaySubscriptionId &&
      current.razorpaySubscriptionId !== subscription.id
    ) {
      try {
        const liveExisting = await fetchRazorpaySubscription(
          current.razorpaySubscriptionId
        );
        if (isOpenProviderStatus(liveExisting.status)) {
          const ended = await cancelRazorpaySubscription(
            current.razorpaySubscriptionId,
            { atCycleEnd: true }
          );
          await applyRazorpaySubscriptionEventUnlocked(
            ended,
            "subscription.cancelled",
            { cancelAtPeriodEnd: true }
          );
        }
      } catch (error) {
        console.error("[razorpay checkout] scheduled replacement lookup failed", {
          organizationId,
          error: error instanceof Error ? error.message : "unknown",
        });
      }
    }
    return "scheduled";
  }
  const confirmed = await confirmedSubscription(subscription);

  if (!grantsPaidAccess(confirmed.subscription, confirmed.hasPaidCharge)) {
    const providerStatus = confirmed.subscription.status.toLowerCase();
    if (AWAITING_CHARGE_STATUSES.has(providerStatus)) {
      throw new Error("Subscription payment is processing.");
    }
    throw new Error("Subscription is not in a paid state.");
  }

  try {
    await activateCheckoutAttempt({
      attempt,
      subscription: confirmed.subscription,
      hasPaidCharge: confirmed.hasPaidCharge,
      invoices: confirmed.invoices,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message ===
        "An existing subscription needs attention before starting another."
    ) {
      await db
        .update(subscriptionCheckoutAttempts)
        .set({
          status: "scheduled",
          providerSubscriptionId: confirmed.subscription.id,
          providerStatus: confirmed.subscription.status,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(subscriptionCheckoutAttempts.id, attempt.id),
            eq(subscriptionCheckoutAttempts.organizationId, organizationId)
          )
        );
      return "scheduled";
    }
    throw error;
  }
  return "active";
}

async function loadTrustedRazorpaySubscription(
  subscriptionId: string
): Promise<RazorpaySubscriptionResponse> {
  try {
    return await fetchRazorpaySubscription(subscriptionId);
  } catch (error) {
    console.error("[razorpay subscription] live lookup failed", {
      subscriptionId,
      error: error instanceof Error ? error.message : "unknown",
    });
    throw new Error("Unable to confirm the subscription with Razorpay.");
  }
}

async function withRazorpaySubscriptionLock<T>(
  subscriptionId: string,
  work: () => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  const [lockA, lockB] = razorpaySubscriptionLockKeys(subscriptionId);
  try {
    await client.query("SELECT pg_advisory_lock($1, $2)", [lockA, lockB]);
    return await work();
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1, $2)", [lockA, lockB]);
    } finally {
      client.release();
    }
  }
}

export async function applyRazorpaySubscriptionEvent(
  subscription: RazorpaySubscriptionResponse,
  eventType: string,
  options?: { cancelAtPeriodEnd?: boolean }
): Promise<boolean> {
  return withRazorpaySubscriptionLock(subscription.id, () =>
    applyRazorpaySubscriptionEventUnlocked(subscription, eventType, options)
  );
}

async function applyRazorpaySubscriptionEventUnlocked(
  subscription: RazorpaySubscriptionResponse,
  eventType: string,
  options?: { cancelAtPeriodEnd?: boolean }
): Promise<boolean> {
  const trusted = await loadTrustedRazorpaySubscription(subscription.id);
  const row = await getSubscriptionForRazorpayId(trusted.id);
  if (!row) {
    const attempt = await resolveTrustedCheckoutAttempt(trusted);
    if (!attempt) return false;
    if (
      trusted.notes?.organizationId &&
      trusted.notes.organizationId !== attempt.organizationId
    ) {
      return false;
    }
    const providerStatus = trusted.status.toLowerCase();
    const startsAt = mapRazorpayPeriodDate(trusted.start_at);
    const stillDeferred = Boolean(startsAt && startsAt.getTime() > Date.now());
    const confirmed = await confirmedSubscription(trusted, { requireInvoices: true });
    const isSuccessful =
      !stillDeferred &&
      grantsPaidAccess(confirmed.subscription, confirmed.hasPaidCharge);
    if (
      TERMINAL_CHECKOUT_ATTEMPT_STATUSES.has(attempt.status.toLowerCase()) &&
      !isSuccessful
    ) {
      return true;
    }
    await db
      .update(subscriptionCheckoutAttempts)
      .set({
        providerSubscriptionId: trusted.id,
        providerStatus: trusted.status,
        status: TERMINAL_PROVIDER_STATUSES.has(providerStatus)
          ? "failed"
          : attempt.status === "scheduled"
            ? "scheduled"
            : "pending",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(subscriptionCheckoutAttempts.id, attempt.id),
          eq(subscriptionCheckoutAttempts.organizationId, attempt.organizationId)
        )
      );
    if (isSuccessful) {
      if (!isPaidPlan(attempt.planId)) return false;
      assertCheckoutPlan(confirmed.subscription, attempt.planId);
      try {
        await activateCheckoutAttempt({
          attempt,
          subscription: confirmed.subscription,
          hasPaidCharge: confirmed.hasPaidCharge,
          invoices: confirmed.invoices,
        });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message ===
            "An existing subscription needs attention before starting another."
        ) {
          await db
            .update(subscriptionCheckoutAttempts)
            .set({
              providerSubscriptionId: trusted.id,
              providerStatus: trusted.status,
              status: "scheduled",
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(subscriptionCheckoutAttempts.id, attempt.id),
                eq(
                  subscriptionCheckoutAttempts.organizationId,
                  attempt.organizationId
                )
              )
            );
          return true;
        }
        throw error;
      }
    }
    return true;
  }

  const confirmed = await confirmedSubscription(trusted, { requireInvoices: true });
  const effective = confirmed.subscription;
  const currentStart = mapRazorpayPeriodDate(effective.current_start);
  const currentEnd = mapRazorpayPeriodDate(effective.current_end);
  const endedAt = mapRazorpayPeriodDate(effective.ended_at);
  const notesPlan = effective.notes?.planId;
  const planId =
    getPlanIdFromRazorpayPlanId(effective.plan_id) ??
    (isPaidPlan(notesPlan ?? "")
      ? (notesPlan as Extract<PlanId, "starter" | "professional">)
      : row.planId);
  let localStatus = mapLocalStatus(
    effective.status.toLowerCase(),
    currentEnd,
    endedAt
  );
  if (grantsPaidAccess(effective, confirmed.hasPaidCharge)) {
    localStatus = "active";
  }
  const billingHold = await organizationSubscriptionHasBillingHold({
    organizationId: row.organizationId,
    razorpaySubscriptionId: trusted.id,
    currentPeriodEnd: currentEnd ?? row.currentPeriodEnd,
  });
  if (billingHold) {
    localStatus = "incomplete";
  }
  const alreadyPaid = hasActivePaidEntitlement({
    planId: row.planId,
    status: row.status,
    trialStart: row.trialStart?.getTime(),
    trialEnd: row.trialEnd?.getTime(),
    currentPeriodEnd: row.currentPeriodEnd?.getTime(),
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  });
  if (
    alreadyPaid &&
    !billingHold &&
    localStatus === "incomplete" &&
    !TERMINAL_PROVIDER_STATUSES.has(effective.status.toLowerCase())
  ) {
    localStatus = "active";
  }
  if (
    row.providerStatus &&
    TERMINAL_PROVIDER_STATUSES.has(row.providerStatus.toLowerCase()) &&
    eventType !== "subscription.resumed" &&
    localStatus === "active" &&
    row.currentPeriodEnd &&
    currentEnd &&
    currentEnd.getTime() <= row.currentPeriodEnd.getTime()
  ) {
    return true;
  }
  const scheduledCancellation =
    options?.cancelAtPeriodEnd ??
    (eventType === "subscription.resumed"
      ? false
      : eventType === "subscription.cancelled"
        ? Boolean(currentEnd && currentEnd.getTime() > Date.now() && !endedAt)
        : Boolean(trusted.change_scheduled_at));

  const billingInterval = await billingIntervalForPlan(effective.plan_id);

  await db
    .update(subscriptions)
    .set({
      planId,
      status: localStatus,
      billingInterval,
      provider: "razorpay",
      providerStatus: effective.status,
      razorpayPlanId: effective.plan_id,
      razorpayCustomerId: effective.customer_id ?? row.razorpayCustomerId,
      currentPeriodStart: currentStart ?? row.currentPeriodStart,
      currentPeriodEnd: currentEnd ?? row.currentPeriodEnd,
      cancelAtPeriodEnd: scheduledCancellation,
      canceledAt: endedAt,
      updatedAt: new Date(),
    })
    .where(eq(subscriptions.razorpaySubscriptionId, trusted.id));

  if (row.status !== localStatus || row.planId !== planId) {
    await recordSubscriptionSecurityEventBestEffort({
      eventType: SUBSCRIPTION_SECURITY_EVENTS.entitlementChanged,
      category: "subscription",
      severity: "important",
      outcome: "success",
      actor: { kind: "system", systemActor: "system.job" },
      organizationId: row.organizationId,
      entityType: "subscription",
      entityId: row.organizationId,
      metadata: {
        razorpaySubscriptionId: maskProviderIdentifier(trusted.id),
        previousState: row.status,
        subscriptionState: localStatus,
        previousPlan: row.planId,
        planId,
        entitlementResult: localStatus,
      },
    });
  }
  if (localStatus === "active" && isPaidPlan(planId)) {
    await recordSubscriptionSecurityEventBestEffort({
      eventType: alreadyPaid
        ? SUBSCRIPTION_SECURITY_EVENTS.renewed
        : SUBSCRIPTION_SECURITY_EVENTS.activated,
      category: "subscription",
      severity: "important",
      outcome: "success",
      actor: { kind: "system", systemActor: "system.job" },
      organizationId: row.organizationId,
      entityType: "subscription",
      entityId: row.organizationId,
      metadata: {
        razorpaySubscriptionId: maskProviderIdentifier(trusted.id),
        planId,
        billingInterval,
        subscriptionState: localStatus,
        entitlementResult: "granted",
        providerEventType: eventType,
      },
    });
  }

  if (isPaidPlan(planId)) {
    await recordPaidRazorpayInvoices({
      organizationId: row.organizationId,
      planId,
      subscriptionId: effective.id,
      invoices: confirmed.invoices,
      periodStart: currentStart ?? row.currentPeriodStart ?? undefined,
      periodEnd: currentEnd ?? row.currentPeriodEnd ?? undefined,
    });
    if (localStatus === "active") {
      await notifySubscriptionPayments({
        organizationId: row.organizationId,
        invoices: confirmed.invoices,
        planId,
        billingInterval,
        subscriptionId: effective.id,
        status: localStatus,
        nextBillingDate: currentEnd ?? row.currentPeriodEnd,
        initialActivation: !alreadyPaid,
      });
    }
  }

  if (
    eventType === "subscription.cancelled" ||
    eventType === "subscription.completed" ||
    localStatus === "canceled"
  ) {
    try {
      await notifySubscriptionCancelled({
        organizationId: row.organizationId,
        planId,
        razorpaySubscriptionId: effective.id,
        accessEndsOn: currentEnd ?? row.currentPeriodEnd,
        eventKey: eventType || localStatus,
      });
    } catch {
      console.error("[subscription] cancellation email failed");
    }
  }

  return eventType.length > 0;
}

export async function syncOrganizationReceipts(
  organizationId: string,
  existing?: Awaited<ReturnType<typeof getOrganizationSubscription>>
) {
  const row = existing ?? (await getOrganizationSubscription(organizationId));
  if (!row?.razorpaySubscriptionId) return;
  try {
    const invoices = await fetchRazorpaySubscriptionInvoices(row.razorpaySubscriptionId);
    await recordPaidRazorpayInvoices({
      organizationId,
      planId: isPaidPlan(row.planId) ? row.planId : null,
      subscriptionId: row.razorpaySubscriptionId,
      invoices,
      periodStart: row.currentPeriodStart ?? undefined,
      periodEnd: row.currentPeriodEnd ?? undefined,
    });
  } catch (error) {
    console.error("[billing receipt sync]", {
      organizationId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

async function reconcileScheduledPlanChange({
  organizationId,
  attempt,
  row,
}: {
  organizationId: string;
  attempt: typeof subscriptionCheckoutAttempts.$inferSelect;
  row: Awaited<ReturnType<typeof getOrganizationSubscription>>;
}): Promise<void> {
  const scheduledId = attempt.providerSubscriptionId?.trim();
  if (!scheduledId) return;
  if (row?.razorpaySubscriptionId?.trim() === scheduledId) {
    await syncOrganizationReceipts(organizationId, row);
    return;
  }

  let live: RazorpaySubscriptionResponse;
  try {
    live = await fetchRazorpaySubscription(scheduledId);
  } catch (error) {
    console.error("[razorpay reconcile] scheduled subscription lookup failed", {
      organizationId,
      error: error instanceof Error ? error.message : "unknown",
    });
    if (row) await syncOrganizationReceipts(organizationId, row);
    return;
  }

  const startsAt = mapRazorpayPeriodDate(live.start_at);
  if (startsAt && startsAt.getTime() > Date.now()) {
    if (row) await syncOrganizationReceipts(organizationId, row);
    return;
  }

  const confirmed = await confirmedSubscription(live, { requireInvoices: true });
  if (!grantsPaidAccess(confirmed.subscription, confirmed.hasPaidCharge)) {
    if (row) await syncOrganizationReceipts(organizationId, row);
    return;
  }

  const oldId = row?.razorpaySubscriptionId?.trim() || null;
  if (oldId && oldId !== live.id) {
    try {
      const liveExisting = await fetchRazorpaySubscription(oldId);
      if (isOpenProviderStatus(liveExisting.status)) {
        if (row) await syncOrganizationReceipts(organizationId, row);
        return;
      }
    } catch (error) {
      console.error("[razorpay reconcile] existing subscription lookup failed", {
        organizationId,
        error: error instanceof Error ? error.message : "unknown",
      });
      if (row) await syncOrganizationReceipts(organizationId, row);
      return;
    }
  }

  await applyRazorpaySubscriptionEvent(live, "subscription.charged");
}

async function observeReconciliationDiscrepancies(organizationId: string) {
  const row = await getOrganizationSubscription(organizationId);
  if (!row?.razorpaySubscriptionId) return;
  let live: RazorpaySubscriptionResponse;
  try {
    live = await fetchRazorpaySubscription(row.razorpaySubscriptionId);
  } catch {
    return;
  }
  const mismatches: string[] = [];
  if (live.id !== row.razorpaySubscriptionId) {
    mismatches.push("subscription_id_mismatch");
  }
  const livePlan = getPlanIdFromRazorpayPlanId(live.plan_id);
  if (livePlan && row.planId !== livePlan) {
    mismatches.push("plan_mismatch");
  }
  const liveInterval = await billingIntervalForPlan(live.plan_id).catch(() => null);
  if (liveInterval && row.billingInterval && row.billingInterval !== liveInterval) {
    mismatches.push("interval_mismatch");
  }
  const paidLocal = hasActivePaidEntitlement({
    planId: row.planId,
    status: row.status,
    trialStart: row.trialStart?.getTime(),
    trialEnd: row.trialEnd?.getTime(),
    currentPeriodEnd: row.currentPeriodEnd?.getTime(),
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  });
  let hasPaidCharge = false;
  try {
    const confirmed = await confirmedSubscription(live, { requireInvoices: true });
    hasPaidCharge = confirmed.hasPaidCharge;
    if (paidLocal && !grantsPaidAccess(confirmed.subscription, confirmed.hasPaidCharge)) {
      mismatches.push("local_active_without_paid_evidence");
    }
    if (
      grantsPaidAccess(confirmed.subscription, confirmed.hasPaidCharge) &&
      row.status !== "active" &&
      row.status !== "incomplete"
    ) {
      mismatches.push("paid_provider_with_inactive_local_state");
    }
    if (grantsPaidAccess(confirmed.subscription, confirmed.hasPaidCharge)) {
      const paidInvoice = confirmed.invoices.find(
        (invoice) => invoice.status === "paid" && invoice.payment_id
      );
      if (paidInvoice?.payment_id) {
        const receipts = await db
          .select({ id: billingReceipts.id })
          .from(billingReceipts)
          .where(
            and(
              eq(billingReceipts.organizationId, organizationId),
              eq(billingReceipts.providerPaymentId, paidInvoice.payment_id)
            )
          )
          .limit(1);
        if (receipts.length === 0) {
          mismatches.push("paid_provider_missing_local_receipt");
        }
      }
    }
  } catch {
    return;
  }
  const entitled = hasActivePaidEntitlement({
    planId: row.planId,
    status: row.status,
    trialStart: row.trialStart?.getTime(),
    trialEnd: row.trialEnd?.getTime(),
    currentPeriodEnd: row.currentPeriodEnd?.getTime(),
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  });
  if (entitled && row.status !== "active" && row.planId !== "free") {
    mismatches.push("entitlement_inconsistent_with_subscription_state");
  }
  if (!paidLocal && row.status === "active" && isPaidPlan(row.planId) && !hasPaidCharge) {
    mismatches.push("entitlement_inconsistent_with_subscription_state");
  }
  if (mismatches.length === 0) return;
  await recordSubscriptionSecurityEventBestEffort({
    eventType: SUBSCRIPTION_SECURITY_EVENTS.reconciliationMismatch,
    category: "subscription",
    severity: "critical",
    outcome: "detected",
    actor: { kind: "system", systemActor: "system.job" },
    organizationId,
    entityType: "subscription",
    entityId: organizationId,
    metadata: {
      mismatches,
      localStatus: row.status,
      localPlan: row.planId,
      providerStatus: live.status,
      razorpaySubscriptionId: maskProviderIdentifier(row.razorpaySubscriptionId),
    },
  });
}

export async function reconcileOrganizationBilling(organizationId: string) {
  await observeReconciliationDiscrepancies(organizationId);
  const row = await getOrganizationSubscription(organizationId);
  const [attempt] = await db
    .select()
    .from(subscriptionCheckoutAttempts)
    .where(eq(subscriptionCheckoutAttempts.organizationId, organizationId))
    .limit(1);
  if (attempt?.status === "scheduled" && attempt.providerSubscriptionId) {
    await reconcileScheduledPlanChange({ organizationId, attempt, row });
    return;
  }
  const alreadyPaid =
    row != null &&
    hasActivePaidEntitlement({
      planId: row.planId,
      status: row.status,
      trialStart: row.trialStart?.getTime(),
      trialEnd: row.trialEnd?.getTime(),
      currentPeriodEnd: row.currentPeriodEnd?.getTime(),
      cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    });
  if (alreadyPaid) {
    await syncOrganizationReceipts(organizationId, row);
    if (
      row?.razorpaySubscriptionId &&
      (await organizationSubscriptionHasBillingHold({
        organizationId,
        razorpaySubscriptionId: row.razorpaySubscriptionId,
        currentPeriodEnd: row.currentPeriodEnd,
      }))
    ) {
      await applyRazorpaySubscriptionEvent(
        await fetchRazorpaySubscription(row.razorpaySubscriptionId),
        "subscription.charged"
      );
    }
    return;
  }
  if (
    row?.razorpaySubscriptionId &&
    (await organizationSubscriptionHasBillingHold({
      organizationId,
      razorpaySubscriptionId: row.razorpaySubscriptionId,
      currentPeriodEnd: row.currentPeriodEnd,
    }))
  ) {
    await syncOrganizationReceipts(organizationId, row);
    return;
  }
  let subscriptionId =
    row?.razorpaySubscriptionId || attempt?.providerSubscriptionId || "";
  if (!subscriptionId && attempt) {
    // Operational recovery for uncertain attempts: search Razorpay by the
    // exact checkoutAttemptId stored in live notes. An empty or incomplete
    // search never authorizes another create.
    const recovery = await recoverOrphanCheckoutAttempt(attempt);
    if (recovery.kind === "recovered") {
      await markSubscriptionCheckoutCreated({
        attemptId: attempt.id,
        subscription: recovery.subscription,
      });
      subscriptionId = recovery.subscription.id;
    }
  }
  if (!subscriptionId) return;
  try {
    const subscription = await fetchRazorpaySubscription(subscriptionId);
    await applyRazorpaySubscriptionEvent(subscription, "subscription.charged");
  } catch (error) {
    console.error("[razorpay reconcile]", {
      organizationId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

export async function getOrganizationCheckoutRecovery(organizationId: string): Promise<{
  state: "none" | "processing" | "reusable" | "needs_attention" | "unverified";
  providerStatus: string | null;
  message: string | null;
}> {
  const attempt = await readCheckoutAttemptForOrg(organizationId);
  if (!attempt) {
    return { state: "none", providerStatus: null, message: null };
  }
  if (!attempt.providerSubscriptionId) {
    if (
      attempt.status === "creating" ||
      attempt.status === "pending" ||
      attempt.status === "failed" ||
      attempt.status === UNCERTAIN_CHECKOUT_STATUS
    ) {
      return {
        state: "unverified",
        providerStatus: attempt.providerStatus,
        message: customerPendingCheckoutMessage({ reason: "orphan" }),
      };
    }
    return { state: "none", providerStatus: null, message: null };
  }
  const lookup = await lookupCheckoutProvider(attempt.providerSubscriptionId);
  if (lookup.kind !== "found") {
    return {
      state: "unverified",
      providerStatus: attempt.providerStatus,
      message: customerPendingCheckoutMessage({ reason: "unverified" }),
    };
  }
  const kind = checkoutRecoveryKind({
    status: lookup.status,
    hasPaidCharge: lookup.hasPaidCharge,
  });
  if (kind === "paid" || kind === "terminal") {
    return { state: "none", providerStatus: lookup.status, message: null };
  }
  if (kind === "reusable") {
    return {
      state: "reusable",
      providerStatus: lookup.status,
      message:
        "Checkout is ready to resume. Continue payment to finish starting this subscription.",
    };
  }
  if (kind === "needs_attention") {
    return {
      state: "needs_attention",
      providerStatus: lookup.status,
      message:
        "This subscription needs attention before another checkout can start. Paid access is unchanged until the current period ends.",
    };
  }
  if (kind === "processing") {
    return {
      state: "processing",
      providerStatus: lookup.status,
      message: customerPendingCheckoutMessage({ status: lookup.status }),
    };
  }
  return {
    state: "unverified",
    providerStatus: lookup.status,
    message: customerPendingCheckoutMessage({ reason: "unverified" }),
  };
}

function webhookAdvisoryLockKeys(eventId: string): [number, number] {
  const digest = createHash("sha256").update(`razorpay:${eventId}`).digest();
  return [digest.readInt32BE(0), digest.readInt32BE(4)];
}

/**
 * Serializes one Razorpay event with a session advisory lock and the unique
 * (provider, event_id) row. Concurrent duplicates wait, then see processedAt.
 * A failed handler leaves processedAt null so Razorpay can retry.
 */
export async function processClaimedRazorpayWebhookEvent(
  input: {
    eventId: string;
    eventType: string;
    subscriptionId?: string;
  },
  work: () => Promise<void>
): Promise<"processed" | "already_processed"> {
  const client = await getPool().connect();
  const [lockA, lockB] = webhookAdvisoryLockKeys(input.eventId);
  try {
    await client.query("SELECT pg_advisory_lock($1, $2)", [lockA, lockB]);

    await client.query(
      `INSERT INTO subscription_webhook_events (provider, event_id, event_type, subscription_id)
       VALUES ('razorpay', $1, $2, $3)
       ON CONFLICT (provider, event_id) DO NOTHING`,
      [input.eventId, input.eventType, input.subscriptionId ?? null]
    );

    const existing = await client.query<{ id: string; processed_at: Date | null }>(
      `SELECT id, processed_at
       FROM subscription_webhook_events
       WHERE provider = 'razorpay' AND event_id = $1
       LIMIT 1`,
      [input.eventId]
    );
    const row = existing.rows[0];
    if (!row) {
      throw new Error("Webhook event could not be claimed.");
    }
    if (row.processed_at) return "already_processed";

    await work();

    await client.query(
      `UPDATE subscription_webhook_events
       SET processed_at = NOW()
       WHERE id = $1 AND processed_at IS NULL`,
      [row.id]
    );

    return "processed";
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1, $2)", [lockA, lockB]);
    } finally {
      client.release();
    }
  }
}

export async function markRazorpayWebhookEventProcessed(eventId: string) {
  await db
    .update(subscriptionWebhookEvents)
    .set({ processedAt: new Date() })
    .where(
      and(
        eq(subscriptionWebhookEvents.provider, "razorpay"),
        eq(subscriptionWebhookEvents.eventId, eventId)
      )
    );
}
