export function publicDonationCampaignPath(campaignId: string): string {
  return `/give/${encodeURIComponent(campaignId.trim())}`;
}
