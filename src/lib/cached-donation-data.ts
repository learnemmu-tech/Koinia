import { cache } from "react";

import { unstable_cache } from "next/cache";



import { getActiveDonationCampaigns } from "./firebase-donation-queries";
import { getDonationCampaignById } from "@/lib/postgres/features";

import { toPublicDonationCampaign } from "@/lib/donations/public-campaign-dto";
import type { ContentQueryInput } from "@/lib/content/content-scope";
import {
  contentCacheKey,
  recordMatchesContentQuery,
} from "@/lib/content/content-scope";



const REVALIDATE_SECONDS = 60;



function tenantCacheKey(scope: ContentQueryInput): string {
  return contentCacheKey(scope);
}

export async function getActiveDonationCampaignsCached(
  scope: ContentQueryInput,
  limit?: number,
  offset?: number
) {
  const key = tenantCacheKey(scope);

  return unstable_cache(
    async () => getActiveDonationCampaigns(scope, { limit, offset }),
    ["active-donation-campaigns", key, limit != null ? `limit-${limit}` : "all", `offset-${offset ?? 0}`],
    { revalidate: REVALIDATE_SECONDS, tags: ["donations", `tenant-${key}`] }
  )();
}



export const getDonationCampaignByIdCached = cache(
  async (scope: ContentQueryInput, campaignId: string) => {
    const key = tenantCacheKey(scope);
    return unstable_cache(
      async () => {
        const campaign = await getDonationCampaignById(campaignId);
        if (!campaign || !recordMatchesContentQuery(campaign, scope)) {
          return null;
        }
        return toPublicDonationCampaign(campaign);
      },

      ["donation-campaign-by-id", key, campaignId],

      {

        revalidate: REVALIDATE_SECONDS,

        tags: [`donation-campaign-${campaignId}`, `tenant-${key}`],

      }

    )();

  }

);


