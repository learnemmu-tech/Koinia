import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { donationCampaigns } from "@/db/schema";
import { churches } from "@/db/schema/tenants";
import { mapPublicDonationCampaign } from "@/lib/postgres/mappers";
import { isPostgresUuid } from "@/lib/postgres/uuid";
import type { FirebaseDonationCampaign } from "@/types/firebase-donation";
import { toPublicDonationCampaign } from "@/lib/donations/public-campaign-dto";

export { toPublicDonationCampaign };

export type PublicDonationChurchBrand = {
  name: string;
  logoUrl: string | null;
  slug: string | null;
};

export type PublicDonationCampaign = {
  campaign: FirebaseDonationCampaign;
  church: PublicDonationChurchBrand | null;
};

function campaignIsInPublicWindow(startsAt: Date | null, endsAt: Date | null) {
  const now = Date.now();
  if (startsAt && startsAt.getTime() > now) return false;
  if (endsAt && endsAt.getTime() < now) return false;
  return true;
}

/** Published donor page: active campaigns only. Inactive or unknown IDs stay hidden. */
export async function getPublicActiveDonationCampaign(
  campaignId: string
): Promise<PublicDonationCampaign | null> {
  const id = campaignId.trim();
  if (!isPostgresUuid(id)) return null;

  const [row] = await db
    .select()
    .from(donationCampaigns)
    .where(eq(donationCampaigns.id, id))
    .limit(1);
  if (!row || row.status !== "active") return null;
  if (!campaignIsInPublicWindow(row.startsAt, row.endsAt)) return null;

  const campaign = mapPublicDonationCampaign(row);
  if (!row.churchId) {
    return { campaign, church: null };
  }

  const [church] = await db
    .select({
      name: churches.name,
      logoUrl: churches.logoUrl,
      slug: churches.slug,
      isActive: churches.isActive,
      organizationId: churches.organizationId,
    })
    .from(churches)
    .where(eq(churches.id, row.churchId))
    .limit(1);
  if (!church?.isActive) return null;
  if (row.organizationId && church.organizationId !== row.organizationId) {
    return null;
  }

  return {
    campaign,
    church: {
      name: church.name,
      logoUrl: church.logoUrl,
      slug: church.slug,
    },
  };
}
