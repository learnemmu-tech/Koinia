import { NextResponse } from "next/server";

import { donationCheckoutApiSchema } from "@/lib/donation-form-validation";
import {
  bindDonationCheckoutReference,
  createPendingDonation,
} from "@/lib/donation-server";
import { getDonationCampaignById } from "@/lib/firebase-donation-queries";
import { resolveAppOrigin } from "@/lib/join-url";
import { getConfiguredPaymentProvider } from "@/lib/payments";
import { rateLimitDonationCheckout } from "@/lib/rate-limit";

function getBaseUrl(): string {
  const origin = resolveAppOrigin();
  if (
    process.env.NODE_ENV === "production" &&
    /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(origin)
  ) {
    throw new Error("NEXT_PUBLIC_APP_URL is not configured.");
  }
  return origin;
}

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export async function POST(request: Request) {
  // PUBLIC_MUTATION: donor checkout is unauthenticated and rate limited.
  try {
    const rate = await rateLimitDonationCheckout(clientIp(request));
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many donation attempts. Please try again later." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = donationCheckoutApiSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const campaign = await getDonationCampaignById(parsed.data.campaignId);
    if (!campaign || campaign.status !== "active") {
      return NextResponse.json(
        { error: "This campaign is not accepting donations." },
        { status: 404 }
      );
    }

    if (campaign.contentScope !== "platform_public") {
      return NextResponse.json(
        {
          error:
            "Church donations are paid directly to the church. Use the church's UPI or bank details. FaithSouls does not collect these funds.",
        },
        { status: 409 }
      );
    }

    const provider = getConfiguredPaymentProvider();
    const baseUrl = getBaseUrl();

    const created = await createPendingDonation({
      campaignId: campaign.id,
      donorName: parsed.data.donorName,
      donorEmail: parsed.data.donorEmail,
      amount: parsed.data.amount,
      currency: campaign.currency,
      isAnonymous: parsed.data.isAnonymous,
      paymentProvider: provider.id,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    const donationId = created.id;

    if (created.checkoutReference) {
      return NextResponse.json({
        donationId,
        provider: provider.id,
        orderId: created.checkoutReference,
        sessionId: created.checkoutReference,
        amount: parsed.data.amount,
        currency: campaign.currency,
        campaignTitle: campaign.title,
        reused: true,
      });
    }

    const checkout = await provider.createCheckoutSession({
      donationId,
      campaignId: campaign.id,
      campaignTitle: campaign.title,
      amount: parsed.data.amount,
      currency: campaign.currency,
      donorName: parsed.data.donorName,
      donorEmail: parsed.data.donorEmail,
      isAnonymous: parsed.data.isAnonymous,
      successUrl: `${baseUrl}/donations/success`,
      cancelUrl: `${baseUrl}/donations/${encodeURIComponent(campaign.id)}?cancelled=1`,
    });

    // Bind provider checkout/order id to the pending donation so client verify
    // cannot complete a different donation with a valid signature.
    const checkoutReference = checkout.orderId ?? checkout.sessionId;
    if (checkoutReference) {
      await bindDonationCheckoutReference(donationId, checkoutReference);
    }

    return NextResponse.json({
      donationId,
      provider: checkout.provider,
      checkoutUrl: checkout.checkoutUrl,
      sessionId: checkout.sessionId,
      orderId: checkout.orderId,
      publicKey: checkout.publicKey,
      amount: parsed.data.amount,
      currency: campaign.currency,
      campaignTitle: campaign.title,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to start checkout.";
    const notConfigured = message.toLowerCase().includes("not configured");
    const status = notConfigured ? 503 : 500;
    // Never return provider/DB internals to clients in production.
    const safeMessage = notConfigured
      ? "Donations are temporarily unavailable. Payment provider is not configured."
      : "Unable to start checkout.";
    return NextResponse.json({ error: safeMessage }, { status });
  }
}
