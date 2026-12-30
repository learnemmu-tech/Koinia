import { NextResponse } from "next/server";

import {
  abandonSubscriptionCheckoutAttempt,
} from "@/lib/subscription/razorpay-subscription-server";
import {
  authErrorResponse,
  requireBillingAdmin,
} from "@/lib/subscription/subscription-api-auth";
import {
  maskProviderIdentifier,
  recordSubscriptionSecurityEventBestEffort,
  SUBSCRIPTION_SECURITY_EVENTS,
} from "@/lib/security/subscription-events";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      organizationId?: string;
      subscriptionId?: string;
    };
    if (!body.subscriptionId?.trim()) {
      return NextResponse.json(
        { error: "Missing subscription id." },
        { status: 400 }
      );
    }

    const auth = await requireBillingAdmin(request, body.organizationId);
    const abandoned = await abandonSubscriptionCheckoutAttempt({
      organizationId: auth.organizationId,
      subscriptionId: body.subscriptionId.trim(),
    });
    if (abandoned) {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.checkoutAbandoned,
        category: "subscription",
        severity: "routine",
        outcome: "success",
        actor: { kind: "authenticated", clerkId: auth.clerkId },
        organizationId: auth.organizationId,
        metadata: {
          razorpaySubscriptionId: maskProviderIdentifier(body.subscriptionId.trim()),
          outcome: "abandoned",
        },
        request,
      });
    }

    return NextResponse.json({
      abandoned,
      organizationId: auth.organizationId,
      subscriptionId: body.subscriptionId.trim(),
      state: abandoned ? "abandoned" : "not_transitioned",
    });
  } catch (error) {
    const authError = authErrorResponse(error);
    if (
      authError.status !== 403 ||
      authError.error !== "Unable to authorize billing action."
    ) {
      return NextResponse.json(
        { error: authError.error },
        { status: authError.status }
      );
    }
    console.error(
      "[api/subscription/razorpay/abandon]",
      error instanceof Error ? error.message : "request failed"
    );
    return NextResponse.json(
      { error: "Unable to release subscription checkout." },
      { status: 500 }
    );
  }
}