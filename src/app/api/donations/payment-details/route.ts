import { NextResponse } from "next/server";

import { publicBankPaymentDetails } from "@/lib/donations/church-receiving";
import { rateLimitDonationCheckout } from "@/lib/rate-limit";

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export async function GET(request: Request) {
  const rate = await rateLimitDonationCheckout(clientIp(request));
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const campaignId = new URL(request.url).searchParams.get("campaignId")?.trim();
  if (!campaignId) {
    return NextResponse.json({ error: "Campaign is required." }, { status: 400 });
  }
  const details = await publicBankPaymentDetails(campaignId);
  if (!details) {
    return NextResponse.json(
      { error: "Bank transfer details are not available for this campaign." },
      { status: 404 }
    );
  }
  return NextResponse.json({
    campaignId: details.campaignId,
    method: details.method,
    accountHolderName: details.accountHolderName,
    bankName: details.bankName,
    accountNumber: details.accountNumber,
    ifscCode: details.ifscCode,
    branchName: details.branchName,
    instructions: details.instructions,
    recipient: "church",
    currency: "INR",
  });
}
