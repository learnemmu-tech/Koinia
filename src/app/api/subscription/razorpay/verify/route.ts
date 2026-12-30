import { NextResponse } from "next/server";

import { verifyRazorpaySubscriptionSignature } from "@/lib/payments/razorpay-subscriptions";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import {
  maskProviderIdentifier,
  recordSubscriptionSecurityEventBestEffort,
  SUBSCRIPTION_SECURITY_EVENTS,
} from "@/lib/security/subscription-events";
import { markRazorpayCheckoutAuthorized } from "@/lib/subscription/razorpay-subscription-server";
import {
  authErrorResponse,
  requireBillingAdmin,
} from "@/lib/subscription/subscription-api-auth";

export async function POST(request: Request) {
  let organizationId: string | undefined;
  let clerkId: string | undefined;
  let subscriptionId: string | undefined;
  let paymentId: string | undefined;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      organizationId?: string;
      subscriptionId?: string;
      paymentId?: string;
      signature?: string;
    };
    if (!body.subscriptionId || !body.paymentId || !body.signature) {
      return NextResponse.json({ error: "Missing subscription verification fields." }, { status: 400 });
    }
    subscriptionId = body.subscriptionId;
    paymentId = body.paymentId;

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
          : SUBSCRIPTION_SECURITY_EVENTS.verificationUnauthorized,
        category: "authorization",
        severity: "high",
        outcome: "denied",
        actor: decoded
          ? { kind: "authenticated", clerkId: decoded.uid }
          : { kind: "anonymous" },
        organizationId: actorUser?.organizationId ?? null,
        metadata: {
          failureCategory: error instanceof Error ? error.message : "unauthorized",
        },
        request,
      });
      throw error;
    }
    organizationId = auth.organizationId;
    clerkId = auth.clerkId;

    await recordSubscriptionSecurityEventBestEffort({
      eventType: SUBSCRIPTION_SECURITY_EVENTS.paymentVerificationStarted,
      category: "payment",
      severity: "routine",
      outcome: "success",
      actor: { kind: "authenticated", clerkId: auth.clerkId },
      organizationId: auth.organizationId,
      metadata: {
        razorpaySubscriptionId: maskProviderIdentifier(body.subscriptionId),
        razorpayPaymentId: maskProviderIdentifier(body.paymentId),
      },
      request,
    });

    if (
      !verifyRazorpaySubscriptionSignature({
        paymentId: body.paymentId,
        subscriptionId: body.subscriptionId,
        signature: body.signature,
      })
    ) {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.verificationSignatureFailed,
        category: "payment",
        severity: "high",
        outcome: "denied",
        actor: { kind: "authenticated", clerkId: auth.clerkId },
        organizationId: auth.organizationId,
        metadata: {
          razorpaySubscriptionId: maskProviderIdentifier(body.subscriptionId),
          razorpayPaymentId: maskProviderIdentifier(body.paymentId),
          failureCategory: "invalid_signature",
        },
        request,
      });
      return NextResponse.json({ error: "Invalid subscription signature." }, { status: 400 });
    }

    const result = await markRazorpayCheckoutAuthorized({
      organizationId: auth.organizationId,
      subscriptionId: body.subscriptionId,
    });

    await recordSubscriptionSecurityEventBestEffort({
      eventType: SUBSCRIPTION_SECURITY_EVENTS.paymentVerified,
      category: "payment",
      severity: "important",
      outcome: "success",
      actor: { kind: "authenticated", clerkId: auth.clerkId },
      organizationId: auth.organizationId,
      metadata: {
        razorpaySubscriptionId: maskProviderIdentifier(body.subscriptionId),
        razorpayPaymentId: maskProviderIdentifier(body.paymentId),
        paymentState: result,
        subscriptionState: result,
        entitlementResult: result,
      },
      request,
    });

    if (result === "scheduled") {
      return NextResponse.json({
        verified: true,
        scheduled: true,
        message:
          "Your current plan stays active until this period ends. The new plan starts then, after Razorpay confirms that charge.",
      });
    }

    return NextResponse.json({ verified: true });
  } catch (error) {
    const authError = authErrorResponse(error);
    if (authError.status !== 403 || authError.error !== "Unable to authorize billing action.") {
      return NextResponse.json({ error: authError.error }, { status: authError.status });
    }
    console.error("[api/subscription/razorpay/verify]", error instanceof Error ? error.message : "request failed");
    const message = error instanceof Error ? error.message : "";
    if (message === "Subscription payment is processing.") {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.paymentVerificationFailed,
        category: "payment",
        severity: "important",
        outcome: "failed",
        actor: clerkId
          ? { kind: "authenticated", clerkId }
          : { kind: "anonymous" },
        organizationId: organizationId ?? null,
        metadata: {
          razorpaySubscriptionId: maskProviderIdentifier(subscriptionId),
          razorpayPaymentId: maskProviderIdentifier(paymentId),
          failureCategory: "payment_processing",
        },
        request,
      });
      return NextResponse.json({ verified: true, pending: true });
    }
    if (message === "Subscription plan does not match the checkout.") {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.planValidationFailed,
        category: "subscription",
        severity: "high",
        outcome: "denied",
        actor: clerkId
          ? { kind: "authenticated", clerkId }
          : { kind: "anonymous" },
        organizationId: organizationId ?? null,
        metadata: { failureCategory: "checkout_plan_mismatch" },
        request,
      });
      return NextResponse.json({ error: message }, { status: 409 });
    }
    if (
      message === "Subscription is not in a paid state." ||
      message === "Unable to confirm the subscription with Razorpay." ||
      message === "Subscription checkout attempt not found."
    ) {
      await recordSubscriptionSecurityEventBestEffort({
        eventType:
          message === "Subscription checkout attempt not found."
            ? SUBSCRIPTION_SECURITY_EVENTS.crossTenantAccessDenied
            : SUBSCRIPTION_SECURITY_EVENTS.activationRejected,
        category: "subscription",
        severity: "high",
        outcome: "denied",
        actor: clerkId
          ? { kind: "authenticated", clerkId }
          : { kind: "anonymous" },
        organizationId: organizationId ?? null,
        metadata: {
          razorpaySubscriptionId: maskProviderIdentifier(subscriptionId),
          razorpayPaymentId: maskProviderIdentifier(paymentId),
          failureCategory:
            message === "Subscription is not in a paid state."
              ? "unpaid"
              : message === "Unable to confirm the subscription with Razorpay."
                ? "provider_unconfirmed"
                : "checkout_not_found",
        },
        request,
      });
      return NextResponse.json({ error: "Subscription is not active." }, { status: 409 });
    }
    await recordSubscriptionSecurityEventBestEffort({
      eventType: SUBSCRIPTION_SECURITY_EVENTS.paymentVerificationFailed,
      category: "payment",
      severity: "high",
      outcome: "failed",
      actor: clerkId
        ? { kind: "authenticated", clerkId }
        : { kind: "anonymous" },
      organizationId: organizationId ?? null,
      metadata: { failureCategory: "verification_failed" },
      request,
    });
    return NextResponse.json({ error: "Unable to verify subscription." }, { status: 500 });
  }
}
