import type { Metadata } from "next";

import {
  DonationCampaignDetailClient,
} from "@/components/donations/donation-campaign-detail-client";
import { JsonLd } from "@/components/seo/json-ld";
import { getPublicActiveDonationCampaign } from "@/lib/donations/public-campaign";
import { buildBreadcrumbJsonLd, buildPageMetadata } from "@/lib/seo";

export const revalidate = 60;

type DonationCampaignPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: DonationCampaignPageProps): Promise<Metadata> {
  const { id } = await params;
  const published = await getPublicActiveDonationCampaign(id);
  const campaign = published?.campaign ?? null;

  if (!campaign || campaign.status !== "active") {
    return { title: "Campaign Not Found" };
  }

  return buildPageMetadata({
    title: campaign.title,
    description:
      campaign.description ??
      "Support this Christian ministry campaign through secure online giving on FaithSouls.",
    path: `/donations/${encodeURIComponent(id)}`,
    keywords: [campaign.title, "Christian donation", "ministry giving", "online giving"],
  });
}

export default async function DonationCampaignPage({
  params,
}: DonationCampaignPageProps) {
  const { id } = await params;
  const published = await getPublicActiveDonationCampaign(id);
  const campaign = published?.campaign ?? null;
  const path = `/donations/${encodeURIComponent(id)}`;

  return (
    <article
      aria-label={campaign?.title ?? "Donation campaign"}
      className="-mx-4 min-h-full bg-background sm:-mx-6 md:-mx-8"
    >
      {campaign ?
        <JsonLd
          data={buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Donations", path: "/donations" },
            { name: campaign.title, path },
          ])}
        />
      : null}
      <DonationCampaignDetailClient
        campaignId={id}
        initialCampaign={campaign}
        church={published?.church ?? null}
        clientSync={false}
      />
    </article>
  );
}
