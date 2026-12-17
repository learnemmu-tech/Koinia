/**
 * Safe matching for Razorpay donation payment.failed events.
 * Does not mark a row failed unless the HMAC-verified event names the
 * donation and the bound Razorpay order.
 */
export function razorpayFailedPaymentCanMarkDonation(input: {
  donation: {
    campaignId: string;
    transactionId: string;
    paymentStatus: string;
    paymentProvider: string;
  };
  campaignId: string;
  orderId?: string | null;
}): "fail" | "already_failed" | "ignore" {
  if (input.donation.paymentProvider !== "razorpay") return "ignore";
  if (input.donation.campaignId !== input.campaignId) return "ignore";
  const orderId = input.orderId?.trim() ?? "";
  if (!orderId || orderId.startsWith("pending_")) return "ignore";
  if (input.donation.transactionId !== orderId) return "ignore";
  if (input.donation.paymentStatus === "completed") return "ignore";
  if (input.donation.paymentStatus === "failed") return "already_failed";
  if (input.donation.paymentStatus !== "pending") return "ignore";
  return "fail";
}
