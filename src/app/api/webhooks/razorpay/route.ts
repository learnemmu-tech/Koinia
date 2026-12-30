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
import {
  recordSubscriptionSecurityEventBestEffort,
  SUBSCRIPTION_SECURITY_EVENTS,
} from "@/lib/security/subscription-events";

async function recordWebhookEvent(input: {
  request: Request;
  eventType: string;
  severity: "routine" | "important" | "high" | "critical";
  outcome: "success" | "denied" | "failed" | "detected";
  webhookEventId?: string | null;
  signatureValid: boolean;
  organizationId?: string | null;
  metadata?: Record<string, unknown>;
  once?: boolean;
}) {
  await recordSubscriptionSecurityEventBestEffort({
    eventType: input.eventType,
    category: "webhook",
    severity: input.severity,
    outcome: input.outcome,
    actor: { kind: "system", systemActor: "webhook.razorpay" },
    organizationId: input.organizationId ?? null,
    entityType: input.webhookEventId ? "razorpay_webhook_event" : null,
    entityId: input.webhookEventId ?? null,
    metadata: {
      provider: "razorpay",
      eventType: input.metadata?.providerEventType ?? null,
      signatureValid: input.signatureValid,
      processingOutcome: input.metadata?.processingOutcome ?? input.outcome,
      ...input.metadata,
    },
    webhook: {
      provider: "razorpay",
      eventId: input.signatureValid ? input.webhookEventId ?? null : null,
      signatureValid: input.signatureValid,
    },
    request: input.request,
    once: input.once,
  });
}

export async function POST(request: Request) {
  // PUBLIC_MUTATION: Razorpay signature is verified before any state change.
  let trustedEventId: string | undefined;
  let trustedEventType: string | undefined;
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
      await recordWebhookEvent({
        request,
        eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookSignatureFailed,
        severity: "high",
        outcome: "denied",
        signatureValid: false,
        metadata: {
          providerEventType: null,
          processingOutcome: "missing_signature",
        },
      });
      return NextResponse.json({ error: "Missing signature." }, { status: 400 });
    }

    if (!verifyRazorpayWebhookSignature(payload, signature)) {
      await recordWebhookEvent({
        request,
        eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookSignatureFailed,
        severity: "high",
        outcome: "denied",
        signatureValid: false,
        metadata: {
          providerEventType: null,
          processingOutcome: "invalid_signature",
        },
      });
      return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
    }

    const subscriptionEvent = parseRazorpaySubscriptionEvent(payload);
    trustedEventType = subscriptionEvent.event;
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
        trustedEventId = eventId;
        await recordWebhookEvent({
          request,
          eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookProcessingStarted,
          severity: "routine",
          outcome: "success",
          webhookEventId: eventId,
          signatureValid: true,
          metadata: {
            providerEventType: subscriptionEvent.event,
            processingOutcome: "started",
          },
          once: true,
        });
        const claimed = await processClaimedRazorpayWebhookEvent(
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
        if (claimed === "already_processed") {
          await recordWebhookEvent({
            request,
            eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookDuplicateReceived,
            severity: "important",
            outcome: "detected",
            webhookEventId: eventId,
            signatureValid: true,
            metadata: {
              providerEventType: subscriptionEvent.event,
              processingOutcome: "duplicate",
            },
            once: true,
          });
          return NextResponse.json({ received: true });
        }
        await recordSubscriptionSecurityEventBestEffort({
          eventType: SUBSCRIPTION_SECURITY_EVENTS.paymentFailed,
          category: "payment",
          severity: "important",
          outcome: "failed",
          actor: { kind: "system", systemActor: "webhook.razorpay" },
          metadata: {
            providerEventType: subscriptionEvent.event,
            failureCategory: payment?.error_reason ?? payment?.error_code ?? "payment_failed",
          },
          webhook: {
            provider: "razorpay",
            eventId,
            signatureValid: true,
          },
          request,
          once: true,
        });
        await recordWebhookEvent({
          request,
          eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookProcessed,
          severity: "routine",
          outcome: "success",
          webhookEventId: eventId,
          signatureValid: true,
          metadata: {
            providerEventType: subscriptionEvent.event,
            processingOutcome: "processed",
          },
          once: true,
        });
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
      trustedEventId = eventId;
      await recordWebhookEvent({
        request,
        eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookProcessingStarted,
        severity: "routine",
        outcome: "success",
        webhookEventId: eventId,
        signatureValid: true,
        metadata: {
          providerEventType: adjustment.event,
          processingOutcome: "started",
        },
        once: true,
      });
      const claimed = await processClaimedRazorpayWebhookEvent(
        {
          eventId,
          eventType: adjustment.event,
          subscriptionId: paymentId || undefined,
        },
        async () => {
          await applyRazorpayRefundOrDisputeEvent(adjustment);
        }
      );
      if (claimed === "already_processed") {
        await recordWebhookEvent({
          request,
          eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookDuplicateReceived,
          severity: "important",
          outcome: "detected",
          webhookEventId: eventId,
          signatureValid: true,
          metadata: {
            providerEventType: adjustment.event,
            processingOutcome: "duplicate",
          },
          once: true,
        });
        return NextResponse.json({ received: true });
      }
      await recordWebhookEvent({
        request,
        eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookProcessed,
        severity: "routine",
        outcome: "success",
        webhookEventId: eventId,
        signatureValid: true,
        metadata: {
          providerEventType: adjustment.event,
          processingOutcome: "processed",
        },
        once: true,
      });
      return NextResponse.json({ received: true });
    }
    if (subscriptionEvent.event.startsWith("subscription.")) {
      const subscription = subscriptionEvent.payload?.subscription?.entity;
      if (!subscription) {
        await recordWebhookEvent({
          request,
          eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookInvalidPayload,
          severity: "high",
          outcome: "denied",
          webhookEventId: subscriptionEvent.id ?? null,
          signatureValid: true,
          metadata: {
            providerEventType: subscriptionEvent.event,
            processingOutcome: "invalid_payload",
          },
        });
        return NextResponse.json({ error: "Invalid subscription webhook." }, { status: 400 });
      }

      const eventId =
        subscriptionEvent.id ?? createHash("sha256").update(payload).digest("hex");
      trustedEventId = eventId;
      await recordWebhookEvent({
        request,
        eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookProcessingStarted,
        severity: "routine",
        outcome: "success",
        webhookEventId: eventId,
        signatureValid: true,
        metadata: {
          providerEventType: subscriptionEvent.event,
          processingOutcome: "started",
        },
        once: true,
      });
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
        await recordWebhookEvent({
          request,
          eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookDuplicateReceived,
          severity: "important",
          outcome: "detected",
          webhookEventId: eventId,
          signatureValid: true,
          metadata: {
            providerEventType: subscriptionEvent.event,
            processingOutcome: "duplicate",
          },
          once: true,
        });
        return NextResponse.json({ received: true });
      }
      await recordWebhookEvent({
        request,
        eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookProcessed,
        severity: "routine",
        outcome: "success",
        webhookEventId: eventId,
        signatureValid: true,
        metadata: {
          providerEventType: subscriptionEvent.event,
          processingOutcome: "processed",
        },
        once: true,
      });
      return NextResponse.json({ received: true });
    }

    // Donation orders are not settled here. Razorpay is subscriptions only.
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error(
      "[webhooks/razorpay]",
      error instanceof Error ? error.message : "processing failed"
    );
    await recordWebhookEvent({
      request,
      eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookProcessingFailed,
      severity: "high",
      outcome: "failed",
      webhookEventId: trustedEventId ?? null,
      signatureValid: Boolean(trustedEventId),
      metadata: {
        providerEventType: trustedEventType ?? null,
        processingOutcome: "failed",
        failureCategory:
          error instanceof Error ? error.message.slice(0, 120) : "processing_failed",
      },
    });
    if (
      error instanceof Error &&
      error.message === "Subscription event could not be applied."
    ) {
      await recordWebhookEvent({
        request,
        eventType: SUBSCRIPTION_SECURITY_EVENTS.webhookStateMismatch,
        severity: "high",
        outcome: "detected",
        webhookEventId: trustedEventId ?? null,
        signatureValid: Boolean(trustedEventId),
        metadata: {
          providerEventType: trustedEventType ?? null,
          processingOutcome: "state_mismatch",
        },
      });
    }
    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 }
    );
  }
}
