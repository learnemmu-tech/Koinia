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
  try {
    const body = (await request.json().catch(() => ({}))) as {
      planId?: string;
      organizationId?: string;
      requestId?: string;
      billingInterval?: string;
    };
    if (body.planId !== "starter" && body.planId !== "professional") {
      return NextResponse.json({ error: "Unsupported subscription plan." }, { status: 400 });
    }
    planId = body.planId;
    billingInterval = body.billingInterval === "yearly" ? "yearly" : "monthly";

    const auth = await requireBillingAdmin(request, body.organizationId);
    organizationId = auth.organizationId;
    const rateLimit = await rateLimitSubscriptionRequest(auth.appUserId);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many subscription attempts. Please try again later." },
        { status: 429 }
      );
    }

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

    await validateRazorpayCheckoutPlan({
      planId,
      billingInterval,
    });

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
        return NextResponse.json({
          mode: "checkout",
          key: getRazorpayPublicKey(),
          subscriptionId: createdSubscriptionId,
          planId,
          billingInterval,
        });
      }
      await markSubscriptionCheckoutUncertain(attemptId);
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
        return NextResponse.json(
          {
            mode: "pending",
            message: customerPendingCheckoutMessage({ reason: "unverified" }),
          },
          { status: 202 }
        );
      }
      await markSubscriptionCheckoutFailed(attemptId);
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
