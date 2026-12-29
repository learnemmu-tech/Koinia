import { NextResponse } from "next/server";

import { donationCheckoutApiSchema } from "@/lib/donation-form-validation";
import { GATEWAY_DONATIONS_DISABLED_MESSAGE } from "@/lib/donations/razorpay-donation-policy";
import { getDonationCampaignById } from "@/lib/firebase-donation-queries";
import { rateLimitDonationCheckout } from "@/lib/rate-limit";

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export async function POST(request: Request) {
  // PUBLIC_MUTATION: donation checkout is disabled. No gateway may collect gifts.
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

    return NextResponse.json(
      { error: GATEWAY_DONATIONS_DISABLED_MESSAGE },
      { status: 409 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to start checkout." },
      { status: 500 }
    );
  }
}
