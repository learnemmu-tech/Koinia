import { NextResponse } from "next/server";

import { mapRazorpayPeriodDate } from "@/lib/payments/razorpay-subscriptions";
import { cancelOrganizationRazorpaySubscription } from "@/lib/subscription/razorpay-subscription-server";
import {
  authErrorResponse,
  requireBillingAdmin,
} from "@/lib/subscription/subscription-api-auth";
import {
  recordSubscriptionSecurityEventBestEffort,
  SUBSCRIPTION_SECURITY_EVENTS,
} from "@/lib/security/subscription-events";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      organizationId?: string;
    };
    const auth = await requireBillingAdmin(request, body.organizationId);
    const subscription = await cancelOrganizationRazorpaySubscription(
      auth.organizationId
    );
    await recordSubscriptionSecurityEventBestEffort({
      eventType: SUBSCRIPTION_SECURITY_EVENTS.entitlementChanged,
      category: "subscription",
      severity: "important",
      outcome: "success",
      actor: { kind: "authenticated", clerkId: auth.clerkId },
      organizationId: auth.organizationId,
      metadata: {
        subscriptionState: subscription.status,
        entitlementResult: "cancel_at_period_end",
      },
      request,
    });

    return NextResponse.json({
      canceled: true,
      endsAt: mapRazorpayPeriodDate(subscription.current_end)?.toISOString() ?? null,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "No Razorpay subscription found.") {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    const authError = authErrorResponse(error);
    if (authError.status !== 403 || authError.error !== "Unable to authorize billing action.") {
      return NextResponse.json({ error: authError.error }, { status: authError.status });
    }
    console.error("[api/subscription/razorpay/cancel]", error instanceof Error ? error.message : "request failed");
    return NextResponse.json({ error: "Unable to cancel subscription." }, { status: 500 });
  }
}
