import "server-only";

import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import { getDonationCampaignById } from "@/lib/postgres/features";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { userCanReviewChurchMemberships } from "@/lib/postgres/session";
import type { FirebaseDonationCampaign } from "@/types/firebase-donation";

export class DonationCampaignAccessError extends Error {
  constructor(message = "You do not have access to this campaign.") {
    super(message);
    this.name = "DonationCampaignAccessError";
  }
}

/** Full campaign record for an authorised church or platform administrator. */
export async function loadDonationCampaignForAdmin(
  clerkId: string,
  campaignId: string
): Promise<FirebaseDonationCampaign | null> {
  const campaign = await getDonationCampaignById(campaignId);
  if (!campaign) return null;

  const appUser = await getAppUserByClerkId(clerkId);
  if (!appUser) throw new DonationCampaignAccessError();

  if (campaign.contentScope === "platform_public" || !campaign.churchId) {
    if (!isPlatformSuperAdmin(appUser.platformRole)) {
      throw new DonationCampaignAccessError();
    }
    return campaign;
  }

  const allowed = await userCanReviewChurchMemberships(
    clerkId,
    appUser.email,
    campaign.churchId
  );
  if (!allowed) throw new DonationCampaignAccessError();
  return campaign;
}
