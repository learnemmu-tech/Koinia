import "server-only";

import { and, eq, gte, sql } from "drizzle-orm";
import { headers } from "next/headers";

import { db } from "@/db";
import { securityEvents } from "@/db/schema";

import {
  recordSecurityEvent,
  recordSecurityEventBestEffort,
  type SecurityEventWriter,
} from "./record-event";
import {
  clientIpFromHeaders,
  clerkIdFromSession,
  correlationIdFromHeaders,
  createCorrelationId,
  securityContextFromRequest,
  systemSecurityContext,
  userAgentFromHeaders,
  type SecurityRequestContext,
} from "./request-context";
import type {
  SecurityEventCategory,
  SecurityEventOutcome,
  SecurityEventSeverity,
  SecuritySystemActor,
} from "./event-types";

export const SUBSCRIPTION_SECURITY_EVENTS = {
  checkoutInitiated: "subscription.checkout.initiated",
  checkoutCreated: "subscription.checkout.created",
  checkoutFailed: "subscription.checkout.failed",
  checkoutAbandoned: "subscription.checkout.abandoned",
  checkoutUnknownOutcome: "subscription.checkout.unknown_outcome",
  planValidationFailed: "subscription.plan_validation.failed",
  amountValidationFailed: "subscription.amount_validation.failed",
  unauthorizedCheckoutAttempt: "subscription.unauthorized_checkout_attempt",
  repeatedCheckoutAttempt: "subscription.repeated_checkout_attempt",
  paymentVerificationStarted: "subscription.payment.verification_started",
  paymentVerificationFailed: "subscription.payment.verification_failed",
  paymentVerified: "subscription.payment.verified",
  activated: "subscription.activated",
  renewed: "subscription.renewed",
  activationRejected: "subscription.activation.rejected",
  entitlementChanged: "subscription.entitlement.changed",
  paymentFailed: "subscription.payment.failed",
  checkoutRateLimited: "subscription.checkout.rate_limited",
  repeatedFailureDetected: "subscription.repeated_failure_detected",
  verificationSignatureFailed: "subscription.verification.signature_failed",
  verificationUnauthorized: "subscription.verification.unauthorized",
  crossTenantAccessDenied: "subscription.cross_tenant_access_denied",
  webhookSignatureFailed: "subscription.webhook.signature_failed",
  webhookInvalidPayload: "subscription.webhook.invalid_payload",
  webhookDuplicateReceived: "subscription.webhook.duplicate_received",
  webhookProcessingStarted: "subscription.webhook.processing_started",
  webhookProcessingFailed: "subscription.webhook.processing_failed",
  webhookProcessed: "subscription.webhook.processed",
  webhookStateMismatch: "subscription.webhook.state_mismatch",
  refundCreated: "subscription.refund.created",
  refundProcessed: "subscription.refund.processed",
  refundFailed: "subscription.refund.failed",
  refundSpeedChanged: "subscription.refund.speed_changed",
  disputeCreated: "subscription.dispute.created",
  disputeUnderReview: "subscription.dispute.under_review",
  disputeActionRequired: "subscription.dispute.action_required",
  disputeWon: "subscription.dispute.won",
  disputeLost: "subscription.dispute.lost",
  disputeClosed: "subscription.dispute.closed",
  chargebackDetected: "subscription.chargeback.detected",
  entitlementSuspended: "subscription.entitlement.suspended",
  entitlementRestored: "subscription.entitlement.restored",
  reconciliationMismatch: "subscription.reconciliation.mismatch",
} as const;

export type SubscriptionSecurityEventType =
  (typeof SUBSCRIPTION_SECURITY_EVENTS)[keyof typeof SUBSCRIPTION_SECURITY_EVENTS];

export type SubscriptionEventActor =
  | { kind: "authenticated"; clerkId: string }
  | { kind: "session" }
  | { kind: "anonymous" }
  | { kind: "system"; systemActor: SecuritySystemActor };

type SubscriptionEventInput = {
  eventType: SubscriptionSecurityEventType | string;
  category: SecurityEventCategory;
  severity: SecurityEventSeverity;
  outcome: SecurityEventOutcome;
  actor: SubscriptionEventActor;
  organizationId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  webhook?: {
    provider: string;
    eventId?: string | null;
    signatureValid?: boolean | null;
  } | null;
  request?: Request | null;
  correlationId?: string | null;
  once?: boolean;
};

const REPEATED_WINDOW_MS = 15 * 60 * 1000;
const REPEATED_CHECKOUT_THRESHOLD = 3;
const REPEATED_FAILURE_THRESHOLD = 3;

export function maskProviderIdentifier(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  if (trimmed.length <= 8) return `••••${trimmed.slice(-2)}`;
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function actorFor(actor: SubscriptionEventActor) {
  if (actor.kind === "anonymous") return { source: "anonymous" as const };
  if (actor.kind === "system") {
    return { source: "system" as const, systemActor: actor.systemActor };
  }
  if (actor.kind === "authenticated") {
    return { source: "authenticated" as const, clerkId: actor.clerkId };
  }
  return { source: "session" as const };
}

async function subscriptionContext(
  input: SubscriptionEventInput
): Promise<SecurityRequestContext> {
  if (input.actor.kind === "system" && !input.request) {
    return systemSecurityContext({ correlationId: input.correlationId });
  }
  if (input.request) {
    const context = await securityContextFromRequest(input.request);
    return input.correlationId
      ? { ...context, correlationId: input.correlationId }
      : context;
  }
  try {
    const headerStore = await headers();
    return {
      clerkId: await clerkIdFromSession(),
      correlationId:
        input.correlationId ?? correlationIdFromHeaders(headerStore),
      ipAddress: clientIpFromHeaders(headerStore),
      userAgent: userAgentFromHeaders(headerStore),
      occurredAt: new Date(),
    };
  } catch {
    return {
      clerkId: await clerkIdFromSession(),
      correlationId: input.correlationId ?? createCorrelationId(),
      ipAddress: null,
      userAgent: null,
      occurredAt: new Date(),
    };
  }
}

async function alreadyRecorded(input: {
  eventType: string;
  webhookEventId?: string | null;
  entityId?: string | null;
  organizationId?: string | null;
}): Promise<boolean> {
  const webhookEventId = input.webhookEventId?.trim() || null;
  if (webhookEventId) {
    const [row] = await db
      .select({ id: securityEvents.id })
      .from(securityEvents)
      .where(
        and(
          eq(securityEvents.eventType, input.eventType),
          eq(securityEvents.webhookEventId, webhookEventId)
        )
      )
      .limit(1);
    return Boolean(row);
  }
  return false;
}

function toRecordInput(input: SubscriptionEventInput, context: SecurityRequestContext) {
  return {
    eventType: input.eventType,
    category: input.category,
    severity: input.severity,
    outcome: input.outcome,
    actor: actorFor(input.actor),
    organizationId: input.organizationId,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata ?? {},
    webhook: input.webhook,
    context,
  };
}

export async function recordSubscriptionSecurityEvent(
  executor: SecurityEventWriter,
  input: SubscriptionEventInput
) {
  if (
    input.once &&
    (await alreadyRecorded({
      eventType: input.eventType,
      webhookEventId: input.webhook?.eventId,
      entityId: input.entityId,
      organizationId: input.organizationId,
    }))
  ) {
    return null;
  }
  return recordSecurityEvent(executor, toRecordInput(input, await subscriptionContext(input)));
}

export async function recordSubscriptionSecurityEventBestEffort(
  input: SubscriptionEventInput
) {
  try {
    if (
      input.once &&
      (await alreadyRecorded({
        eventType: input.eventType,
        webhookEventId: input.webhook?.eventId,
        entityId: input.entityId,
        organizationId: input.organizationId,
      }))
    ) {
      return null;
    }
    const recorded = await recordSecurityEventBestEffort(
      db,
      toRecordInput(input, await subscriptionContext(input))
    );
    if (!recorded && (input.severity === "critical" || input.severity === "high")) {
      console.error("[subscription-security] critical event was not recorded", {
        eventType: input.eventType,
        organizationId: input.organizationId ?? null,
      });
    }
    return recorded;
  } catch (error) {
    console.error("[subscription-security] event recording failed", {
      eventType: input.eventType,
      message: error instanceof Error ? error.message : "unknown",
    });
    return null;
  }
}

export async function countRecentSubscriptionEvents(input: {
  organizationId: string;
  eventType: string;
  windowMs?: number;
}): Promise<number> {
  const since = new Date(Date.now() - (input.windowMs ?? REPEATED_WINDOW_MS));
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(securityEvents)
    .where(
      and(
        eq(securityEvents.organizationId, input.organizationId),
        eq(securityEvents.eventType, input.eventType),
        gte(securityEvents.createdAt, since)
      )
    );
  return Number(row?.count ?? 0);
}

export async function maybeRecordRepeatedCheckout(input: {
  organizationId: string;
  clerkId: string;
  request?: Request | null;
  attemptId?: string | null;
}) {
  const count = await countRecentSubscriptionEvents({
    organizationId: input.organizationId,
    eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutInitiated,
  });
  if (count < REPEATED_CHECKOUT_THRESHOLD) return;
  await recordSubscriptionSecurityEventBestEffort({
    eventType: SUBSCRIPTION_SECURITY_EVENTS.repeatedCheckoutAttempt,
    category: "subscription",
    severity: "high",
    outcome: "detected",
    actor: { kind: "authenticated", clerkId: input.clerkId },
    organizationId: input.organizationId,
    entityType: "subscription_checkout_attempt",
    entityId: input.attemptId ?? null,
    metadata: {
      recentCheckoutCount: count,
      windowMinutes: REPEATED_WINDOW_MS / 60000,
    },
    request: input.request,
  });
}

export async function maybeRecordRepeatedFailure(input: {
  organizationId: string;
  clerkId?: string | null;
  request?: Request | null;
  actor?: SubscriptionEventActor;
}) {
  const count = await countRecentSubscriptionEvents({
    organizationId: input.organizationId,
    eventType: SUBSCRIPTION_SECURITY_EVENTS.paymentFailed,
  });
  if (count < REPEATED_FAILURE_THRESHOLD) return;
  await recordSubscriptionSecurityEventBestEffort({
    eventType: SUBSCRIPTION_SECURITY_EVENTS.repeatedFailureDetected,
    category: "payment",
    severity: "high",
    outcome: "detected",
    actor:
      input.actor ??
      (input.clerkId
        ? { kind: "authenticated", clerkId: input.clerkId }
        : { kind: "system", systemActor: "webhook.razorpay" }),
    organizationId: input.organizationId,
    metadata: {
      recentFailureCount: count,
      windowMinutes: REPEATED_WINDOW_MS / 60000,
    },
    request: input.request,
  });
}

export function refundEventTypeFor(
  event: string
): SubscriptionSecurityEventType | null {
  if (event === "refund.created") return SUBSCRIPTION_SECURITY_EVENTS.refundCreated;
  if (event === "refund.processed") return SUBSCRIPTION_SECURITY_EVENTS.refundProcessed;
  if (event === "refund.failed") return SUBSCRIPTION_SECURITY_EVENTS.refundFailed;
  if (event === "refund.speed_changed") {
    return SUBSCRIPTION_SECURITY_EVENTS.refundSpeedChanged;
  }
  return null;
}

export function disputeEventTypeFor(
  event: string
): SubscriptionSecurityEventType | null {
  if (event === "payment.dispute.created") {
    return SUBSCRIPTION_SECURITY_EVENTS.disputeCreated;
  }
  if (event === "payment.dispute.under_review") {
    return SUBSCRIPTION_SECURITY_EVENTS.disputeUnderReview;
  }
  if (event === "payment.dispute.action_required") {
    return SUBSCRIPTION_SECURITY_EVENTS.disputeActionRequired;
  }
  if (event === "payment.dispute.won") return SUBSCRIPTION_SECURITY_EVENTS.disputeWon;
  if (event === "payment.dispute.lost") return SUBSCRIPTION_SECURITY_EVENTS.disputeLost;
  if (event === "payment.dispute.closed") {
    return SUBSCRIPTION_SECURITY_EVENTS.disputeClosed;
  }
  return null;
}
