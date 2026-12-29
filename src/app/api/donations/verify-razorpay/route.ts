import { NextResponse } from "next/server";

import { GATEWAY_DONATIONS_DISABLED_MESSAGE } from "@/lib/donations/razorpay-donation-policy";
import { rateLimitPaymentVerify } from "@/lib/rate-limit";

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export async function POST(request: Request) {
  // PUBLIC_MUTATION: Razorpay donation settlement is disabled.
  const rate = await rateLimitPaymentVerify(clientIp(request));
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many donation attempts. Please try again later." },
      { status: 429 }
    );
  }

  return NextResponse.json(
    { error: GATEWAY_DONATIONS_DISABLED_MESSAGE },
    { status: 409 }
  );
}
