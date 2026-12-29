import type {
  FirebaseDonation,
  FirebaseDonationCampaign,
} from "@/types/firebase-donation";

export function toPublicDonationCampaign(
  campaign: FirebaseDonationCampaign
): FirebaseDonationCampaign {
  return {
    id: campaign.id,
    contentScope: campaign.contentScope,
    churchDirect: campaign.churchDirect ?? Boolean(campaign.churchId),
    title: campaign.title,
    description: campaign.description,
    bannerImage: campaign.bannerImage,
    targetAmount: campaign.targetAmount,
    currentAmount: campaign.currentAmount,
    currency: campaign.currency,
    status: campaign.status,
    createdAt: campaign.createdAt,
    updatedAt: campaign.updatedAt,
  };
}

/** Public donation receipt fields. Tenant IDs and donor email stay off public pages. */
export function toPublicDonation(donation: FirebaseDonation): FirebaseDonation {
  return {
    id: donation.id,
    campaignId: donation.campaignId,
    donorName: donation.isAnonymous ? "Anonymous" : donation.donorName,
    amount: donation.amount,
    currency: donation.currency,
    paymentStatus: donation.paymentStatus,
    paymentProvider: donation.paymentProvider,
    transactionId: donation.transactionId,
    isAnonymous: donation.isAnonymous,
    createdAt: donation.createdAt,
  };
}
