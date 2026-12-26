import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DonationCampaignDetailClient } from "@/components/donations/donation-campaign-detail-client";
import { getPublicActiveDonationCampaign } from "@/lib/donations/public-campaign";
import { publicDonationCampaignPath } from "@/lib/donations/public-campaign-path";
import { buildPageMetadata } from "@/lib/seo";

type PublicGivePageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: PublicGivePageProps): Promise<Metadata> {
  const { id } = await params;
  const published = await getPublicActiveDonationCampaign(id);
  if (!published) return { title: "Campaign Not Found" };
  return buildPageMetadata({
    title: published.campaign.title,
    description:
      published.campaign.description ||
      "Support this church campaign by paying the church directly.",
    path: publicDonationCampaignPath(published.campaign.id),
    keywords: [published.campaign.title, "church donation", "campaign"],
  });
}

export default async function PublicGivePage({ params }: PublicGivePageProps) {
  const { id } = await params;
  const published = await getPublicActiveDonationCampaign(id);
  if (!published) notFound();

  return (
    <article
      aria-label={published.campaign.title}
      className="-mx-4 min-h-full bg-background sm:-mx-6 md:-mx-8"
    >
      <DonationCampaignDetailClient
        campaignId={published.campaign.id}
        initialCampaign={published.campaign}
        church={published.church}
        listHref="/donations"
        clientSync={false}
      />
    </article>
  );
}
