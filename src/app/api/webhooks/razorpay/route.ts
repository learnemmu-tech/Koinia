import { NextResponse } from "next/server";
import { createHash } from "crypto";

import {
  parseRazorpaySubscriptionEvent,
  verifyRazorpayWebhookSignature,
} from "@/lib/payments/razorpay-subscriptions";
import {
  isRazorpayAdjustmentEvent,
  parseRazorpayAdjustmentEvent,
} from "@/lib/subscription/razorpay-refund-policy";
import { applyRazorpayRefundOrDisputeEvent } from "@/lib/subscription/razorpay-refund-server";
import {
  applyRazorpaySubscriptionEvent,
  failSubscriptionCheckoutByProviderId,
  processClaimedRazorpayWebhookEvent,
} from "@/lib/subscription/razorpay-subscription-server";
import { notifySubscriptionPaymentFailed } from "@/lib/subscription/subscription-payment-notice";

export async function POST(request: Request) {
  // PUBLIC_MUTATION: Razorpay signature is verified before any state change.
  try {
    if (!process.env.RAZORPAY_WEBHOOK_SECRET?.trim()) {
      console.error(
        "[webhooks/razorpay] RAZORPAY_WEBHOOK_SECRET is not configured"
      );
      return NextResponse.json(
        { error: "Webhook not configured." },
        { status: 503 }
      );
    }

    const payload = await request.text();
    const signature = request.headers.get("x-razorpay-signature");
    if (!signature) {
      return NextResponse.json({ error: "Missing signature." }, { status: 400 });
    }

    if (!verifyRazorpayWebhookSignature(payload, signature)) {
      return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
    }

    const subscriptionEvent = parseRazorpaySubscriptionEvent(payload);
    if (subscriptionEvent.event === "payment.failed") {
      const payment = (
        subscriptionEvent as typeof subscriptionEvent & {
          payload?: {
            payment?: {
              entity?: {
                id?: string;
                subscription_id?: string;
                error_code?: string;
                error_description?: string;
                error_source?: string;
                error_step?: string;
                error_reason?: string;
              };
            };
          };
        }
      ).payload?.payment?.entity;
      const paymentSubscriptionId = payment?.subscription_id;
      if (paymentSubscriptionId) {
        console.error("[webhooks/razorpay] payment.failed", {
          event: subscriptionEvent.event,
          subscriptionId: paymentSubscriptionId,
          paymentId: payment?.id,
          code: payment?.error_code,
          source: payment?.error_source,
          step: payment?.error_step,
          reason: payment?.error_reason,
          description: payment?.error_description,
        });
        const eventId =
          subscriptionEvent.id ?? createHash("sha256").update(payload).digest("hex");
        await processClaimedRazorpayWebhookEvent(
          {
            eventId,
            eventType: subscriptionEvent.event,
            subscriptionId: paymentSubscriptionId,
          },
          async () => {
            const released = await failSubscriptionCheckoutByProviderId(
              paymentSubscriptionId
            );
            if (!released) return;
            try {
              await notifySubscriptionPaymentFailed({
                razorpaySubscriptionId: paymentSubscriptionId,
                paymentId: payment?.id,
              });
            } catch {
              console.error("[webhooks/razorpay] payment failed email skipped");
            }
          }
        );
        return NextResponse.json({ received: true });
      }
    }
    if (isRazorpayAdjustmentEvent(subscriptionEvent.event)) {
      const adjustment = parseRazorpayAdjustmentEvent(payload);
      const paymentId =
        adjustment.payload?.payment?.entity?.id?.trim() ||
        adjustment.payload?.refund?.entity?.payment_id?.trim() ||
        adjustment.payload?.dispute?.entity?.payment_id?.trim() ||
        "";
      const eventId =
        adjustment.id ??
        subscriptionEvent.id ??
        createHash("sha256").update(payload).digest("hex");
      await processClaimedRazorpayWebhookEvent(
        {
          eventId,
          eventType: adjustment.event,
          subscriptionId: paymentId || undefined,
        },
        async () => {
          await applyRazorpayRefundOrDisputeEvent(adjustment);
        }
      );
      return NextResponse.json({ received: true });
    }
    if (subscriptionEvent.event.startsWith("subscription.")) {
      const subscription = subscriptionEvent.payload?.subscription?.entity;
      if (!subscription) {
        return NextResponse.json({ error: "Invalid subscription webhook." }, { status: 400 });
      }

      const eventId =
        subscriptionEvent.id ?? createHash("sha256").update(payload).digest("hex");
      const claimed = await processClaimedRazorpayWebhookEvent(
        {
          eventId,
          eventType: subscriptionEvent.event,
          subscriptionId: subscription.id,
        },
        async () => {
          const applied = await applyRazorpaySubscriptionEvent(
            subscription,
            subscriptionEvent.event
          );
          if (!applied) {
            throw new Error("Subscription event could not be applied.");
          }
        }
      );
      if (claimed === "already_processed") {
        return NextResponse.json({ received: true });
      }
      return NextResponse.json({ received: true });
    }

    // Donation orders are not settled here. Razorpay is subscriptions only.
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error(
      "[webhooks/razorpay]",
      error instanceof Error ? error.message : "processing failed"
    );
    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 }
    );
  }
}
