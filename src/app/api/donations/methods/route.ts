import { NextResponse } from "next/server";

import { publicCampaignMethods } from "@/lib/donations/church-receiving";
import { rateLimitDonationCheckout } from "@/lib/rate-limit";

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}

export async function GET(request: Request) {
  const rate = await rateLimitDonationCheckout(clientIp(request));
  if (!rate.allowed) {
    return noStore({ error: "Too many requests." }, 429);
  }
  const campaignId = new URL(request.url).searchParams.get("campaignId")?.trim();
  if (!campaignId) {
    return noStore({ error: "Campaign is required." }, 400);
  }
  const payload = await publicCampaignMethods(campaignId);
  return noStore({
    methods: payload.methods,
    donorAcknowledgement: payload.donorAcknowledgement,
    recipient: "church",
    currency: "INR",
    disclosure:
      "You are paying this church directly. FaithSouls does not receive or settle these funds. A payment reference is not proof of payment until the church verifies it.",
  });
}
