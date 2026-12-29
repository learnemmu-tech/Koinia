/**
 * No payment gateway may collect donation funds.
 * Razorpay is reserved for FaithSouls SaaS subscriptions.
 * Donations are church_direct UPI/bank transfers or authorised offline records.
 */
export const GATEWAY_DONATIONS_DISABLED_MESSAGE =
  "Donations are paid directly to the church by UPI or bank transfer. FaithSouls does not collect donation funds through a payment gateway.";

export const RAZORPAY_DONATIONS_DISABLED_MESSAGE =
  GATEWAY_DONATIONS_DISABLED_MESSAGE;

export function isGatewayDonationProvider(
  provider: string | null | undefined
): boolean {
  const value = provider?.trim().toLowerCase();
  return value === "razorpay" || value === "stripe";
}

export function isRazorpayDonationProvider(
  provider: string | null | undefined
): boolean {
  return provider?.trim().toLowerCase() === "razorpay";
}

export function assertGatewayDonationCheckoutDisabled(): never {
  throw new Error(GATEWAY_DONATIONS_DISABLED_MESSAGE);
}

export function assertRazorpayDonationCheckoutDisabled(): never {
  assertGatewayDonationCheckoutDisabled();
}

export function assertDonationProviderIsNotGateway(
  provider: string | null | undefined
): void {
  if (isGatewayDonationProvider(provider)) {
    throw new Error(GATEWAY_DONATIONS_DISABLED_MESSAGE);
  }
}

export function assertDonationProviderIsNotRazorpay(
  provider: string | null | undefined
): void {
  assertDonationProviderIsNotGateway(provider);
}

export function gatewayDonationSettlementAllowed(): boolean {
  return false;
}

export function razorpayDonationSettlementAllowed(): boolean {
  return gatewayDonationSettlementAllowed();
}
