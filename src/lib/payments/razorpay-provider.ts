import { GATEWAY_DONATIONS_DISABLED_MESSAGE } from "@/lib/donations/razorpay-donation-policy";
import type { DonationCurrency } from "@/types/firebase-donation";

import type {
  CheckoutSessionResult,
  CreateCheckoutParams,
  PaymentProvider,
  VerifiedPaymentEvent,
} from "./types";

type RazorpayPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  notes?: Record<string, string>;
};

function getRazorpayKeyId(): string | null {
  return process.env.RAZORPAY_KEY?.trim() || process.env.RAZORPAY_KEY_ID?.trim() || null;
}

function getRazorpayKeySecret(): string | null {
  return (
    process.env.RAZORPAY_SECRET_KEY?.trim() ||
    process.env.RAZORPAY_KEY_SECRET?.trim() ||
    null
  );
}

function getRazorpayWebhookSecret(): string | null {
  return process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || null;
}

export class RazorpayPaymentProvider implements PaymentProvider {
  readonly id = "razorpay" as const;

  isConfigured(): boolean {
    return Boolean(getRazorpayKeyId() && getRazorpayKeySecret());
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
    const webhookSecret = getRazorpayWebhookSecret();
    if (!webhookSecret || !signature) return null;

    const crypto = await import("crypto");
    const expected = crypto
      .createHmac("sha256", webhookSecret)
      .update(payload)
      .digest("hex");

    const expectedBuf = Buffer.from(expected, "utf8");
    const signatureBuf = Buffer.from(signature, "utf8");
    if (
      expectedBuf.length !== signatureBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, signatureBuf)
    ) {
      throw new Error("Invalid Razorpay webhook signature.");
    }

    const body = JSON.parse(payload) as {
      event: string;
      payload?: {
        payment?: { entity?: RazorpayPayment };
      };
    };

    const payment = body.payload?.payment?.entity;
    if (!payment) return null;

    const donationId = payment.notes?.donationId;
    const campaignId = payment.notes?.campaignId;
    if (!donationId || !campaignId) return null;

    const status =
      body.event === "payment.captured" ? "completed"
      : body.event === "payment.failed" ? "failed"
      : "cancelled";

    return {
      provider: "razorpay",
      transactionId: payment.id,
      donationId,
      campaignId,
      amount: payment.amount / 100,
      currency: payment.currency.toUpperCase() as DonationCurrency,
      status,
      orderId: payment.order_id,
    };
  }
}
