import { triggerDonationCompletedEmails } from "./email/triggers";
import {
  assertDonationProviderIsNotGateway,
  GATEWAY_DONATIONS_DISABLED_MESSAGE,
  isGatewayDonationProvider,
} from "@/lib/donations/razorpay-donation-policy";
import {
  completeDonationPayment as completePgDonation,
  getDonationById,
  getDonationCampaignById,
  type PendingDonationInput,
  type PendingDonationResult,
} from "@/lib/postgres/features";
import { isPostgresUuid } from "@/lib/postgres/uuid";
import {
  toPublicDonation,
  toPublicDonationCampaign,
} from "@/lib/donations/public-campaign-dto";
import type {
  DonationCurrency,
  FirebaseDonation,
  FirebaseDonationCampaign,
  PaymentProviderId,
} from "@/types/firebase-donation";

export type { PendingDonationInput, PendingDonationResult };

export async function createPendingDonation(
  input: PendingDonationInput
): Promise<PendingDonationResult> {
  assertDonationProviderIsNotGateway(input.paymentProvider);
  throw new Error(GATEWAY_DONATIONS_DISABLED_MESSAGE);
}

export async function bindDonationCheckoutReference(
  donationId: string,
  checkoutReference: string
): Promise<void> {
  void donationId;
  void checkoutReference;
  throw new Error(GATEWAY_DONATIONS_DISABLED_MESSAGE);
}

export async function completeDonationPayment(input: {
  donationId: string;
  campaignId: string;
  transactionId: string;
  amount: number;
  currency: DonationCurrency;
  paymentProvider: PaymentProviderId;
  status: "completed" | "failed" | "cancelled";
  orderId?: string;
}): Promise<void> {
  if (
    isGatewayDonationProvider(input.paymentProvider) ||
    input.status === "failed"
  ) {
    if (isGatewayDonationProvider(input.paymentProvider)) {
      throw new Error(GATEWAY_DONATIONS_DISABLED_MESSAGE);
    }
    return;
  }

  if (input.status !== "completed") {
    return;
  }

  const existing = await getDonationById(input.donationId);
  if (!existing) {
    throw new Error("Donation not found.");
  }
  if (
    isGatewayDonationProvider(existing.paymentProvider) ||
    existing.paymentProvider === "church_direct"
  ) {
    throw new Error(GATEWAY_DONATIONS_DISABLED_MESSAGE);
  }
  if (existing.campaignId !== input.campaignId) {
    throw new Error("Donation does not match campaign.");
  }

  // Already completed — idempotent no-op (no duplicate emails).
  if (existing.paymentStatus === "completed") {
    return;
  }

  if (Number(existing.amount) !== input.amount || existing.currency !== input.currency) {
    throw new Error("Payment amount does not match.");
  }

  const result = await completePgDonation({
    donationId: input.donationId,
    transactionId: input.transactionId,
  });
  if (result?.didComplete) {
    void triggerDonationCompletedEmails(input.donationId);
  }
}

export async function getDonationForSuccessPage(
  donationId: string
): Promise<{
  donation: FirebaseDonation;
  campaign: FirebaseDonationCampaign;
} | null> {
  if (!isPostgresUuid(donationId)) return null;
  const donation = await getDonationById(donationId);
  if (!donation) return null;
  const campaign = await getDonationCampaignById(donation.campaignId);
  if (!campaign) return null;
  return {
    donation: toPublicDonation(donation),
    campaign: toPublicDonationCampaign(campaign),
  };
}
