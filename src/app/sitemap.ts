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
import { LEGAL_DOCUMENT_SLUGS, legalDocumentPath } from "@/legal/paths";
import { getPublishedLegalVersion } from "@/lib/legal/repository";
import { listPublishedCatalogBooks } from "@/lib/postgres/books";
import {
  MARKETING_ORIGIN,
  MARKETING_PUBLIC_PATHS,
  RETIRED_APP_HOST,
  isMarketingApexHost,
  isMarketingWwwHost,
  isSharedMarketingHost,
} from "@/lib/marketing/host-routing";
import { STATIC_SITEMAP_PATHS } from "@/lib/seo";

export const revalidate = 3600;

function requestHostname(host: string): string {
  return host.trim().toLowerCase().replace(/:\d+$/, "");
}

function isPlatformSeoHost(host: string): boolean {
  const hostname = requestHostname(host);
  return (
    isMarketingApexHost(host) ||
    isMarketingWwwHost(host) ||
    isSharedMarketingHost(host) ||
    hostname === RETIRED_APP_HOST
  );
}

function sitemapUrl(path: string): string {
  return path === "/" ? MARKETING_ORIGIN : `${MARKETING_ORIGIN}${path}`;
}

function reliableDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function uniqueEntries(entries: MetadataRoute.Sitemap): MetadataRoute.Sitemap {
  const seen = new Set<string>();
  const unique: MetadataRoute.Sitemap = [];
  for (const entry of entries) {
    if (!entry.url.startsWith(`${MARKETING_ORIGIN}`)) continue;
    if (seen.has(entry.url)) continue;
    seen.add(entry.url);
    unique.push(entry);
  }
  return unique;
}

async function publishedLegalEntries(): Promise<MetadataRoute.Sitemap> {
  const published = await Promise.all(
    LEGAL_DOCUMENT_SLUGS.map(async (slug) => {
      const version = await getPublishedLegalVersion(slug).catch(() => null);
      return { slug, version };
    })
  );

  return [
    {
      url: sitemapUrl("/legal"),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    ...published
      .filter(({ version }) => version?.reviewStatus === "published")
      .map(({ slug, version }) => ({
        url: sitemapUrl(legalDocumentPath(slug)),
        lastModified: reliableDate(version?.publishedAt ?? version?.effectiveOn),
        changeFrequency: "yearly" as const,
        priority: 0.3,
      })),
  ];
}

async function platformSitemap(): Promise<MetadataRoute.Sitemap> {
  const [songs, sermons, articles, eventsGrouped, campaigns, books, legalEntries] =
    await Promise.all([
      getPublishedSongsCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => []),
      getPublishedSermonsCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => []),
      getPublishedArticlesCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => []),
      getPublishedEventsGroupedCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => ({
        upcoming: [],
        past: [],
      })),
      getActiveDonationCampaignsCached(PUBLIC_PLATFORM_CONTENT_QUERY).catch(() => []),
      listPublishedCatalogBooks().catch(() => []),
      publishedLegalEntries().catch(() => []),
    ]);

  const marketingEntries: MetadataRoute.Sitemap = MARKETING_PUBLIC_PATHS.map((path) => ({
    url: sitemapUrl(path),
    changeFrequency: "monthly",
    priority: path === "/" ? 1 : 0.8,
  }));

  const staticEntries: MetadataRoute.Sitemap = STATIC_SITEMAP_PATHS.map(
    ({ path, priority, changeFrequency }) => ({
      url: sitemapUrl(path),
      changeFrequency,
      priority,
    })
  );

  const songEntries: MetadataRoute.Sitemap = songs.map((song) => ({
    url: sitemapUrl(`/songs/${encodeURIComponent(song.id)}`),
    lastModified: reliableDate("createdAt" in song ? song.createdAt : undefined),
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const sermonEntries: MetadataRoute.Sitemap = sermons.map((sermon) => ({
    url: sitemapUrl(`/sermons/${encodeURIComponent(sermon.id)}`),
    lastModified: reliableDate(sermon.dateCreated),
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const articleEntries: MetadataRoute.Sitemap = articles.map((article) => ({
    url: sitemapUrl(`/articles/${encodeURIComponent(article.id)}`),
    lastModified: reliableDate(article.dateCreated),
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const allEvents = [...eventsGrouped.upcoming, ...eventsGrouped.past];
  const eventEntries: MetadataRoute.Sitemap = allEvents.map((event) => ({
    url: sitemapUrl(`/events/${encodeURIComponent(event.id)}`),
    lastModified: reliableDate(event.updatedAt),
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  const donationEntries: MetadataRoute.Sitemap = campaigns.map((campaign) => ({
    url: sitemapUrl(`/donations/${encodeURIComponent(campaign.id)}`),
    lastModified: reliableDate(campaign.updatedAt),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  const bookEntries: MetadataRoute.Sitemap = books
    .filter((book) => book.visibility === "public")
    .map((book) => ({
      url: sitemapUrl(`/books/${encodeURIComponent(book.id)}`),
      lastModified: reliableDate(book.updatedAt),
      changeFrequency: "weekly",
      priority: 0.7,
    }));

  return uniqueEntries([
    ...marketingEntries,
    ...staticEntries,
    ...songEntries,
    ...sermonEntries,
    ...articleEntries,
    ...eventEntries,
    ...donationEntries,
    ...bookEntries,
    ...legalEntries,
  ]);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = (await headers()).get("host") ?? "";
  if (isMarketingApexHost(host) || isPlatformSeoHost(host)) {
    return platformSitemap();
  }

  // Church custom domains must not advertise the FaithSouls marketing sitemap.
  return [];
}
