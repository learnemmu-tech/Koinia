import Stripe from "stripe";

import { GATEWAY_DONATIONS_DISABLED_MESSAGE } from "@/lib/donations/razorpay-donation-policy";
import type { DonationCurrency } from "@/types/firebase-donation";

import type {
  CheckoutSessionResult,
  CreateCheckoutParams,
  PaymentProvider,
  VerifiedPaymentEvent,
} from "./types";

function getStripeSecretKey(): string | null {
  return process.env.STRIPE_SECRET_KEY?.trim() || null;
}

function getStripeWebhookSecret(): string | null {
  return process.env.STRIPE_WEBHOOK_SECRET?.trim() || null;
}

export class StripePaymentProvider implements PaymentProvider {
  readonly id = "stripe" as const;

  isConfigured(): boolean {
    return Boolean(getStripeSecretKey());
  }

  private getClient(): Stripe {
    const secretKey = getStripeSecretKey();
    if (!secretKey) {
      throw new Error("Stripe is not configured. Set STRIPE_SECRET_KEY.");
    }
    return new Stripe(secretKey);
  }

  async createCheckoutSession(
    params: CreateCheckoutParams
  ): Promise<CheckoutSessionResult> {
    void params;
    throw new Error(GATEWAY_DONATIONS_DISABLED_MESSAGE);
  }

  async verifyWebhook(
    payload: string,
    signature: string | null
  ): Promise<VerifiedPaymentEvent | null> {
    const webhookSecret = getStripeWebhookSecret();
    if (!webhookSecret || !signature) return null;

    const stripe = this.getClient();
    const event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const donationId = session.metadata?.donationId;
      const campaignId = session.metadata?.campaignId;
      if (!donationId || !campaignId) return null;

      return {
        provider: "stripe",
        transactionId: String(session.payment_intent ?? session.id),
        donationId,
        campaignId,
        amount: (session.amount_total ?? 0) / 100,
        currency: String(session.currency ?? "inr").toUpperCase() as DonationCurrency,
        status: "completed",
      };
    }

    if (
      event.type === "checkout.session.expired" ||
      event.type === "payment_intent.payment_failed"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      const donationId = session.metadata?.donationId;
      const campaignId = session.metadata?.campaignId;
      if (!donationId || !campaignId) return null;

      return {
        provider: "stripe",
        transactionId: String(session.payment_intent ?? session.id),
        donationId,
        campaignId,
        amount: (session.amount_total ?? 0) / 100,
        currency: String(session.currency ?? "inr").toUpperCase() as DonationCurrency,
        status: "failed",
      };
    }

    return null;
  }
}
