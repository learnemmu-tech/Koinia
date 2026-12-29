import { NextResponse } from "next/server";

import { getPaymentProvider } from "@/lib/payments";

export async function POST(request: Request) {
  // PUBLIC_MUTATION: Stripe signature is verified, but donations are never settled.
  try {
    if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) {
      console.error("[webhooks/stripe] STRIPE_WEBHOOK_SECRET is not configured");
      return NextResponse.json(
        { error: "Webhook not configured." },
        { status: 503 }
      );
    }

    const payload = await request.text();
    const signature = request.headers.get("stripe-signature");
    if (!signature) {
      return NextResponse.json({ error: "Missing signature." }, { status: 400 });
    }

    const provider = getPaymentProvider("stripe");
    await provider.verifyWebhook(payload, signature);

    // Donation checkout is disabled. Historical records are left unchanged.
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("[webhooks/stripe]", error);
    return NextResponse.json(
      { error: "Webhook verification failed." },
      { status: 400 }
    );
  }
}
