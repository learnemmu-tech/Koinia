import { NextResponse } from "next/server";

import { publicBankPaymentDetails } from "@/lib/donations/church-receiving";
import { rateLimitDonationPaymentDetails } from "@/lib/rate-limit";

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

/**
 * Anonymous donors must receive the church account number to complete a bank
 * transfer. This endpoint is intentionally public. It is rate limited and
 * uncached. It is not an authentication or administrator boundary.
 */
export async function GET(request: Request) {
  const rate = await rateLimitDonationPaymentDetails(clientIp(request));
  if (!rate.allowed) {
    return noStore({ error: "Too many requests." }, 429);
  }
  const campaignId = new URL(request.url).searchParams.get("campaignId")?.trim();
  if (!campaignId) {
    return noStore({ error: "Campaign is required." }, 400);
  }
  const details = await publicBankPaymentDetails(campaignId);
  if (!details) {
    return noStore(
      { error: "Bank transfer details are not available for this campaign." },
      404
    );
  }
  return noStore({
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
