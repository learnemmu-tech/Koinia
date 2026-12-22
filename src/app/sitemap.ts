import type { MetadataRoute } from "next";
import { headers } from "next/headers";

import { PUBLIC_PLATFORM_CONTENT_QUERY } from "@/lib/content/content-scope";
import { getActiveDonationCampaignsCached } from "@/lib/cached-donation-data";
import { getPublishedEventsGroupedCached } from "@/lib/cached-event-data";
import {
  getPublishedArticlesCached,
  getPublishedSermonsCached,
  getPublishedSongsCached,
} from "@/lib/cached-worship-data";
import { listPublishedCatalogBooks } from "@/lib/postgres/books";
import {
  MARKETING_ORIGIN,
  MARKETING_PUBLIC_PATHS,
  isMarketingApexHost,
  isMarketingWwwHost,
} from "@/lib/marketing/host-routing";
import { STATIC_SITEMAP_PATHS } from "@/lib/seo";
import { absoluteUrl } from "@/lib/utils";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = (await headers()).get("host") ?? "";
  if (isMarketingApexHost(host)) {
    return MARKETING_PUBLIC_PATHS.map((path) => ({
      url: path === "/" ? MARKETING_ORIGIN : `${MARKETING_ORIGIN}${path}`,
      changeFrequency: "monthly",
      priority: path === "/" ? 1 : 0.8,
    }));
  }

  const [songs, sermons, articles, eventsGrouped, campaigns, books] = await Promise.all([
    getPublishedSongsCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => []),
    getPublishedSermonsCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => []),
    getPublishedArticlesCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => []),
    getPublishedEventsGroupedCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => ({
      upcoming: [],
      past: [],
    })),
    getActiveDonationCampaignsCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => []),
    listPublishedCatalogBooks().catch(() => []),
  ]);

  const marketingEntries: MetadataRoute.Sitemap = isMarketingWwwHost(host)
    ? MARKETING_PUBLIC_PATHS.filter(
        (path) => !STATIC_SITEMAP_PATHS.some((entry) => entry.path === path)
      ).map((path) => ({
        url: path === "/" ? MARKETING_ORIGIN : `${MARKETING_ORIGIN}${path}`,
        changeFrequency: "monthly" as const,
        priority: path === "/" ? 1 : 0.8,
      }))
    : [];

  const staticEntries: MetadataRoute.Sitemap = STATIC_SITEMAP_PATHS.map(
    ({ path, priority, changeFrequency }) => ({
      url: isMarketingWwwHost(host)
        ? path === "/"
          ? MARKETING_ORIGIN
          : `${MARKETING_ORIGIN}${path}`
        : absoluteUrl(path),
      lastModified: new Date(),
      changeFrequency,
      priority,
    })
  );

  const songEntries: MetadataRoute.Sitemap = songs.map((song) => ({
    url: absoluteUrl(`/songs/${encodeURIComponent(song.id)}`),
    lastModified: new Date("createdAt" in song && song.createdAt ? song.createdAt : Date.now()),
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const sermonEntries: MetadataRoute.Sitemap = sermons.map((sermon) => ({
    url: absoluteUrl(`/sermons/${encodeURIComponent(sermon.id)}`),
    lastModified: new Date(sermon.dateCreated ?? Date.now()),
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const articleEntries: MetadataRoute.Sitemap = articles.map((article) => ({
    url: absoluteUrl(`/articles/${encodeURIComponent(article.id)}`),
    lastModified: new Date(article.dateCreated ?? Date.now()),
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const allEvents = [...eventsGrouped.upcoming, ...eventsGrouped.past];
  const eventEntries: MetadataRoute.Sitemap = allEvents.map((event) => ({
    url: absoluteUrl(`/events/${encodeURIComponent(event.id)}`),
    lastModified: event.updatedAt ? new Date(event.updatedAt) : new Date(),
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  const donationEntries: MetadataRoute.Sitemap = campaigns.map((campaign) => ({
    url: absoluteUrl(`/donations/${encodeURIComponent(campaign.id)}`),
    lastModified: campaign.updatedAt ? new Date(campaign.updatedAt) : new Date(),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  const bookEntries: MetadataRoute.Sitemap = books
    .filter((book) => book.visibility === "public")
    .map((book) => ({
      url: absoluteUrl(`/books/${encodeURIComponent(book.id)}`),
      lastModified: new Date(book.updatedAt),
      changeFrequency: "weekly",
      priority: 0.7,
    }));

  return [
    ...marketingEntries,
    ...staticEntries,
    ...songEntries,
    ...sermonEntries,
    ...articleEntries,
    ...eventEntries,
    ...donationEntries,
    ...bookEntries,
  ];
}
