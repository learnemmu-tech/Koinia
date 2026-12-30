import { NextResponse } from "next/server";
import { randomUUID } from "crypto";

import { clerkClient } from "@clerk/nextjs/server";

import { rateLimitSubscriptionRequest } from "@/lib/rate-limit";
import {
  createRazorpaySubscription,
  ensureRazorpayCustomer,
  getRazorpayPublicKey,
  validateRazorpayCheckoutPlan,
} from "@/lib/payments/razorpay-subscriptions";
import { deferredSubscriptionStart } from "@/lib/subscription/billing-eligibility";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import {
  getOrganizationSubscription,
  resolveOpenRazorpayBilling,
  claimSubscriptionCheckoutAttempt,
  persistOrRollbackCreatedCheckout,
  markSubscriptionCheckoutFailed,
  markSubscriptionCheckoutUncertain,
  markCheckoutCreateIssued,
  confirmCheckoutCreateAllowed,
  persistRazorpayCustomerId,
  markRazorpayCheckoutAuthorized,
} from "@/lib/subscription/razorpay-subscription-server";
import {
  customerSafeSubscriptionCreateError,
  isUncertainProviderCreateFailure,
} from "@/lib/subscription/razorpay-checkout-failure";
import {
  customerActivatedCheckoutMessage,
  customerPendingCheckoutMessage,
} from "@/lib/subscription/checkout-recovery";
import {
  authErrorResponse,
  requireBillingAdmin,
} from "@/lib/subscription/subscription-api-auth";
import {
  maskProviderIdentifier,
  maybeRecordRepeatedCheckout,
  recordSubscriptionSecurityEventBestEffort,
  SUBSCRIPTION_SECURITY_EVENTS,
} from "@/lib/security/subscription-events";
import { expectedPlanAmountPaise, getRazorpayPlanId } from "@/lib/subscription/razorpay-plan-ids";

async function resolvePayerPrefill(clerkId: string) {
  const appUser = await getAppUserByClerkId(clerkId);
  const name = [appUser?.firstName, appUser?.lastName]
    .filter((value) => Boolean(value?.trim()))
    .join(" ")
    .trim();
  const email = appUser?.email.trim() || undefined;
  let contact: string | undefined;
  try {
    const client = await clerkClient();
    const clerkUser = await client.users.getUser(clerkId);
    const phone =
      clerkUser.primaryPhoneNumber?.phoneNumber ??
      clerkUser.phoneNumbers[0]?.phoneNumber;
    contact = phone?.replace(/\s+/g, "") || undefined;
  } catch {
    contact = undefined;
  }
  return {
    name: name || undefined,
    email,
    contact,
  };
}

export async function POST(request: Request) {
  let attemptId: string | undefined;
  let createdSubscriptionId: string | undefined;
  let checkoutPersisted = false;
  let rollbackHandled = false;
  let createIssued = false;
  let requestId: string | undefined;
  let organizationId: string | undefined;
  let planId: "starter" | "professional" | undefined;
  let billingInterval: "monthly" | "yearly" = "monthly";
  let clerkId: string | undefined;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      planId?: string;
      organizationId?: string;
      requestId?: string;
      billingInterval?: string;
    };
    if (body.planId !== "starter" && body.planId !== "professional") {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.planValidationFailed,
        category: "subscription",
        severity: "high",
        outcome: "denied",
        actor: { kind: "anonymous" },
        metadata: { failureCategory: "unsupported_plan" },
        request,
      });
      return NextResponse.json({ error: "Unsupported subscription plan." }, { status: 400 });
    }
    planId = body.planId;
    billingInterval = body.billingInterval === "yearly" ? "yearly" : "monthly";

    let auth: Awaited<ReturnType<typeof requireBillingAdmin>>;
    try {
      auth = await requireBillingAdmin(request, body.organizationId);
    } catch (error) {
      const decoded = await verifyBearerToken(request).catch(() => null);
      const actorUser = decoded ? await getAppUserByClerkId(decoded.uid) : null;
      const requested = body.organizationId?.trim() || "";
      const crossTenant = Boolean(
        actorUser?.organizationId &&
          requested &&
          actorUser.organizationId !== requested
      );
      await recordSubscriptionSecurityEventBestEffort({
        eventType: crossTenant
          ? SUBSCRIPTION_SECURITY_EVENTS.crossTenantAccessDenied
          : SUBSCRIPTION_SECURITY_EVENTS.unauthorizedCheckoutAttempt,
        category: "authorization",
        severity: "high",
        outcome: "denied",
        actor: decoded
          ? { kind: "authenticated", clerkId: decoded.uid }
          : { kind: "anonymous" },
        organizationId: actorUser?.organizationId ?? null,
        metadata: {
          failureCategory: error instanceof Error ? error.message : "unauthorized",
          requestedPlan: planId,
          billingInterval,
        },
        request,
      });
      throw error;
    }
    organizationId = auth.organizationId;
    clerkId = auth.clerkId;
    const rateLimit = await rateLimitSubscriptionRequest(auth.appUserId);
    if (!rateLimit.allowed) {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutRateLimited,
        category: "subscription",
        severity: "high",
        outcome: "denied",
        actor: { kind: "authenticated", clerkId: auth.clerkId },
        organizationId: auth.organizationId,
        metadata: { requestedPlan: planId, billingInterval },
        request,
      });
      return NextResponse.json(
        { error: "Too many subscription attempts. Please try again later." },
        { status: 429 }
      );
    }

    let resolvedPlanId: string | null = null;
    let expectedAmount: number | null = null;
    try {
      const resolved = getRazorpayPlanId(planId, billingInterval);
      resolvedPlanId = resolved.razorpayPlanId;
      expectedAmount = expectedPlanAmountPaise(
        planId,
        billingInterval,
        resolved.campaign
      );
    } catch {
      resolvedPlanId = null;
    }

    await recordSubscriptionSecurityEventBestEffort({
      eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutInitiated,
      category: "subscription",
      severity: "routine",
      outcome: "success",
      actor: { kind: "authenticated", clerkId: auth.clerkId },
      organizationId: auth.organizationId,
      metadata: {
        requestedPlan: planId,
        billingInterval,
        resolvedPlanId: maskProviderIdentifier(resolvedPlanId),
        expectedAmount,
        currency: "INR",
      },
      request,
    });
    await maybeRecordRepeatedCheckout({
      organizationId: auth.organizationId,
      clerkId: auth.clerkId,
      request,
    });

    const existing = await getOrganizationSubscription(auth.organizationId);
    let startAt: number | undefined;
    const openBilling = await resolveOpenRazorpayBilling(existing);
    if (openBilling.kind === "unreachable") {
      return NextResponse.json(
        {
          error:
            "Unable to confirm the current subscription with the payment provider. Try again shortly.",
        },
        { status: 503 }
      );
    }
    if (openBilling.kind === "open") {
      if (
        existing?.planId === planId &&
        (existing.billingInterval ?? "monthly") === billingInterval
      ) {
        return NextResponse.json(
          { error: "A subscription for this plan already exists." },
          { status: 409 }
        );
      }
      if (openBilling.status !== "active") {
        return NextResponse.json(
          {
            error:
              "An existing subscription needs attention before starting another.",
          },
          { status: 409 }
        );
      }
      const deferred = deferredSubscriptionStart(existing?.currentPeriodEnd ?? null);
      if (deferred === "too_soon") {
        return NextResponse.json(
          {
            error:
              "This card subscription cannot change plans immediately. Try again after the current period ends.",
          },
          { status: 409 }
        );
      }
      if (!deferred || !existing?.razorpaySubscriptionId) {
        return NextResponse.json(
          { error: "An existing subscription needs attention before starting another." },
          { status: 409 }
        );
      }
      startAt = deferred;
    }

    requestId = body.requestId?.trim() || randomUUID();
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId: auth.organizationId,
      requestId,
      planId,
    });
    attemptId = claim.attempt.id;
    if (claim.kind === "reuse" || claim.kind === "conflict" || claim.kind === "already_active") {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.repeatedCheckoutAttempt,
        category: "subscription",
        severity: "important",
        outcome: "detected",
        actor: { kind: "authenticated", clerkId: auth.clerkId },
        organizationId: auth.organizationId,
        entityType: "subscription_checkout_attempt",
        entityId: attemptId,
        metadata: {
          claimKind: claim.kind,
          requestedPlan: planId,
          billingInterval,
        },
        request,
      });
    }
    const prefill = await resolvePayerPrefill(auth.clerkId);
    const existingCustomerId = existing?.razorpayCustomerId ?? null;
    let customerId: string | null = null;
    try {
      customerId = await ensureRazorpayCustomer({
        existingCustomerId,
        name: prefill.name,
        email: prefill.email,
        contact: prefill.contact,
      });
      if (customerId) {
        await persistRazorpayCustomerId({
          organizationId: auth.organizationId,
          customerId,
        });
      }
    } catch (error) {
      console.error("[api/subscription/razorpay/create] customer", {
        organizationId: auth.organizationId,
        error: error instanceof Error ? error.message : "unknown",
      });
      customerId = null;
    }

    if (claim.kind === "scheduled") {
      return NextResponse.json({
        mode: "scheduled_change",
        subscriptionId: claim.attempt.providerSubscriptionId,
        planId,
        billingInterval,
        message:
          "Your plan change is already scheduled for the end of the current billing period. Starter access continues until then.",
      });
    }
    if (claim.kind === "reuse" && claim.attempt.providerSubscriptionId) {
      return NextResponse.json({
        mode: "checkout",
        key: getRazorpayPublicKey(),
        subscriptionId: claim.attempt.providerSubscriptionId,
        planId,
        billingInterval,
        prefill,
      });
    }
    if (claim.kind === "already_active" && claim.attempt.providerSubscriptionId) {
      try {
        const authorized = await markRazorpayCheckoutAuthorized({
          organizationId: auth.organizationId,
          subscriptionId: claim.attempt.providerSubscriptionId,
        });
        if (authorized === "active" || authorized === "scheduled") {
          return NextResponse.json({
            mode: authorized === "scheduled" ? "scheduled_change" : "activated",
            subscriptionId: claim.attempt.providerSubscriptionId,
            planId,
            billingInterval,
            message:
              authorized === "scheduled"
                ? "Your plan change is already scheduled for the end of the current billing period. Starter access continues until then."
                : customerActivatedCheckoutMessage(),
          });
        }
      } catch {
        // Entitlement still comes from verified Razorpay state / webhooks.
      }
      return NextResponse.json(
        { error: "A subscription for this plan already exists." },
        { status: 409 }
      );
    }
    if (claim.kind === "conflict") {
      const pending =
        claim.reason === "processing" || claim.reason === "unverified";
      if (pending) {
        return NextResponse.json(
          {
            mode: "pending",
            status: claim.attempt.providerStatus,
            subscriptionId: claim.attempt.providerSubscriptionId,
            planId,
            billingInterval,
            message: customerPendingCheckoutMessage({
              status: claim.attempt.providerStatus,
              reason: claim.reason === "unverified" ? "unverified" : "processing",
            }),
          },
          { status: 202 }
        );
      }
      return NextResponse.json(
        {
          mode: "pending",
          message:
            "A subscription checkout is already in progress for this organization. Wait a moment and try again.",
        },
        { status: 202 }
      );
    }

    try {
      await validateRazorpayCheckoutPlan({
        planId,
        billingInterval,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const amountFailed = /amount does not match/i.test(message);
      await recordSubscriptionSecurityEventBestEffort({
        eventType: amountFailed
          ? SUBSCRIPTION_SECURITY_EVENTS.amountValidationFailed
          : SUBSCRIPTION_SECURITY_EVENTS.planValidationFailed,
        category: "subscription",
        severity: "high",
        outcome: "denied",
        actor: { kind: "authenticated", clerkId: auth.clerkId },
        organizationId: auth.organizationId,
        entityType: "subscription_checkout_attempt",
        entityId: attemptId,
        metadata: {
          requestedPlan: planId,
          billingInterval,
          resolvedPlanId: maskProviderIdentifier(resolvedPlanId),
          expectedAmount,
          currency: "INR",
          failureCategory: amountFailed ? "amount_mismatch" : "plan_mismatch",
        },
        request,
      });
      throw error;
    }

    const createGate = await confirmCheckoutCreateAllowed({
      organizationId: auth.organizationId,
      planId,
      billingInterval,
    });
    if (createGate.kind === "refuse") {
      if (attemptId) await markSubscriptionCheckoutFailed(attemptId);
      return NextResponse.json(
        { error: createGate.error },
        { status: createGate.status }
      );
    }
    startAt = createGate.startAt;

    const issued = await markCheckoutCreateIssued({
      organizationId: auth.organizationId,
      attemptId,
      requestId,
      expectedExistingRazorpayId: createGate.existingRazorpayId,
    });
    if (!issued) {
      return NextResponse.json(
        {
          mode: "pending",
          message: customerPendingCheckoutMessage({ reason: "unverified" }),
        },
        { status: 202 }
      );
    }
    createIssued = true;

    const subscription = await createRazorpaySubscription({
      organizationId: auth.organizationId,
      planId,
      billingInterval,
      customerId,
      notifyEmail: prefill.email,
      notifyPhone: prefill.contact,
      startAt,
      checkoutAttemptId: attemptId,
      requestId,
      planAlreadyValidated: true,
    });
    createdSubscriptionId = subscription.id;
    const persisted = await persistOrRollbackCreatedCheckout({
      organizationId: auth.organizationId,
      attemptId,
      subscription,
    });
    rollbackHandled = true;
    if (!persisted.persisted) {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutUnknownOutcome,
        category: "subscription",
        severity: "high",
        outcome: "failed",
        actor: { kind: "authenticated", clerkId: auth.clerkId },
        organizationId: auth.organizationId,
        entityType: "subscription_checkout_attempt",
        entityId: attemptId,
        metadata: {
          requestedPlan: planId,
          billingInterval,
          razorpaySubscriptionId: maskProviderIdentifier(subscription.id),
          failureCategory: "persist_unconfirmed",
        },
        request,
      });
      return NextResponse.json(
        {
          mode: "pending",
          status: "uncertain",
          subscriptionId: subscription.id,
          planId,
          billingInterval,
          message: customerPendingCheckoutMessage({ reason: "unverified" }),
        },
        { status: 202 }
      );
    }
    checkoutPersisted = true;

    await recordSubscriptionSecurityEventBestEffort({
      eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutCreated,
      category: "subscription",
      severity: "important",
      outcome: "success",
      actor: { kind: "authenticated", clerkId: auth.clerkId },
      organizationId: auth.organizationId,
      entityType: "subscription_checkout_attempt",
      entityId: attemptId,
      metadata: {
        requestedPlan: planId,
        billingInterval,
        resolvedPlanId: maskProviderIdentifier(subscription.plan_id),
        expectedAmount,
        currency: "INR",
        razorpaySubscriptionId: maskProviderIdentifier(subscription.id),
        outcome: "created",
      },
      request,
    });

    return NextResponse.json({
      mode: "checkout",
      key: getRazorpayPublicKey(),
      subscriptionId: subscription.id,
      planId,
      billingInterval,
      prefill,
    });
  } catch (error) {
    if (
      createdSubscriptionId &&
      !checkoutPersisted &&
      !rollbackHandled &&
      attemptId &&
      organizationId &&
      planId
    ) {
      const recovered = await persistOrRollbackCreatedCheckout({
        organizationId,
        attemptId,
        subscription: {
          id: createdSubscriptionId,
          plan_id: "",
          status: "",
        },
      });
      if (recovered.persisted) {
        checkoutPersisted = true;
        await recordSubscriptionSecurityEventBestEffort({
          eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutCreated,
          category: "subscription",
          severity: "important",
          outcome: "success",
          actor: clerkId
            ? { kind: "authenticated", clerkId }
            : { kind: "anonymous" },
          organizationId,
          entityType: "subscription_checkout_attempt",
          entityId: attemptId,
          metadata: {
            requestedPlan: planId,
            billingInterval,
            razorpaySubscriptionId: maskProviderIdentifier(createdSubscriptionId),
            outcome: "created",
          },
          request,
        });
        return NextResponse.json({
          mode: "checkout",
          key: getRazorpayPublicKey(),
          subscriptionId: createdSubscriptionId,
          planId,
          billingInterval,
        });
      }
      await markSubscriptionCheckoutUncertain(attemptId);
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutUnknownOutcome,
        category: "subscription",
        severity: "high",
        outcome: "failed",
        actor: clerkId
          ? { kind: "authenticated", clerkId }
          : { kind: "anonymous" },
        organizationId,
        entityType: "subscription_checkout_attempt",
        entityId: attemptId,
        metadata: {
          requestedPlan: planId,
          billingInterval,
          razorpaySubscriptionId: maskProviderIdentifier(createdSubscriptionId),
          failureCategory: "persist_unconfirmed",
        },
        request,
      });
      return NextResponse.json(
        {
          mode: "pending",
          status: "uncertain",
          subscriptionId: createdSubscriptionId,
          planId,
          billingInterval,
          message: customerPendingCheckoutMessage({ reason: "unverified" }),
        },
        { status: 202 }
      );
    }
    if (attemptId && !checkoutPersisted) {
      if (createIssued && isUncertainProviderCreateFailure(error)) {
        await markSubscriptionCheckoutUncertain(attemptId);
        await recordSubscriptionSecurityEventBestEffort({
          eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutUnknownOutcome,
          category: "subscription",
          severity: "high",
          outcome: "failed",
          actor: clerkId
            ? { kind: "authenticated", clerkId }
            : { kind: "anonymous" },
          organizationId: organizationId ?? null,
          entityType: "subscription_checkout_attempt",
          entityId: attemptId,
          metadata: {
            requestedPlan: planId ?? null,
            billingInterval,
            failureCategory: "unknown_provider_create",
          },
          request,
        });
        return NextResponse.json(
          {
            mode: "pending",
            message: customerPendingCheckoutMessage({ reason: "unverified" }),
          },
          { status: 202 }
        );
      }
      await markSubscriptionCheckoutFailed(attemptId);
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutFailed,
        category: "subscription",
        severity: "important",
        outcome: "failed",
        actor: clerkId
          ? { kind: "authenticated", clerkId }
          : { kind: "anonymous" },
        organizationId: organizationId ?? null,
        entityType: "subscription_checkout_attempt",
        entityId: attemptId,
        metadata: {
          requestedPlan: planId ?? null,
          billingInterval,
          failureCategory: "provider_create_failed",
        },
        request,
      });
    }
    const authError = authErrorResponse(error);
    if (authError.status !== 403 || authError.error !== "Unable to authorize billing action.") {
      return NextResponse.json({ error: authError.error }, { status: authError.status });
    }
    const safe = customerSafeSubscriptionCreateError(error);
    console.error("[api/subscription/razorpay/create]", {
      classification: safe.classification,
      error: error instanceof Error ? error.message : "request failed",
    });
    return NextResponse.json({ error: safe.error }, { status: safe.status });
  }
}
