import type { Metadata } from "next";

import { MARKETING_SOCIAL_LINKS } from "@/config/marketing";
import { siteConfig } from "@/config/site";
import { MARKETING_ORIGIN } from "@/lib/marketing/host-routing";
import { PLANS, getActivePlanAmount } from "@/lib/subscription/plans";
import { absoluteUrl } from "@/lib/utils";

const RETIRED_APP_HOST = "app.faithsouls.com";

function originHostname(origin: string): string | null {
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Canonical origin for public FaithSouls SEO output.
 * Production always uses https://www.faithsouls.com so preview hosts and the
 * retired app subdomain never appear in canonicals, Open Graph, or JSON-LD.
 */
export function canonicalPublicOrigin(): string {
  const vercelEnv = process.env.VERCEL_ENV ?? process.env.NEXT_PUBLIC_VERCEL_ENV;
  if (vercelEnv === "production" || process.env.NODE_ENV === "production") {
    return MARKETING_ORIGIN;
  }

  const fallback = absoluteUrl("").replace(/\/$/, "") || siteConfig.url.replace(/\/$/, "");
  const hostname = originHostname(fallback);
  if (!hostname || hostname === RETIRED_APP_HOST || hostname === "faithsouls.com") {
    return MARKETING_ORIGIN;
  }
  return fallback;
}

export function canonicalPublicUrl(path: string): string {
  const origin = canonicalPublicOrigin();
  if (!path || path === "/") return origin;
  return `${origin}${path.startsWith("/") ? path : `/${path}`}`;
}

function configuredSocialProfiles(): string[] {
  return Object.values(MARKETING_SOCIAL_LINKS).filter((url) => url.trim().length > 0);
}

/** Default platform keywords for Christian worship & ministry SEO. */
export const SEO_KEYWORDS = [
  "Christian worship",
  "worship songs",
  "worship lyrics",
  "Christian sermons",
  "biblical teaching",
  "Christian articles",
  "prayer requests",
  "ministry events",
  "Christian donations",
  "faith community",
  "church platform",
  "worship ministry",
  "FaithSouls",
] as const;

export type PageMetadataOptions = {
  /** Page title without site suffix — root template adds `| FaithSouls`. */
  title: string;
  description: string;
  /** URL path starting with `/`. */
  path: string;
  keywords?: string[];
  /** Absolute or site-relative image URL for OG/Twitter. */
  image?: string;
  imageAlt?: string;
  imageWidth?: number;
  imageHeight?: number;
  type?: "website" | "article" | "music.song";
  noIndex?: boolean;
  /** When true, use `/api/og` even if a default image exists. */
  useDynamicOg?: boolean;
};

export function buildOgImageUrl(options: {
  title: string;
  description: string;
  image?: string;
}): string {
  const image =
    options.image ?
      options.image.startsWith("http") ?
        options.image
      : canonicalPublicUrl(options.image)
    : "";

  const params = new URLSearchParams({
    title: options.title,
    description: options.description,
    image,
  });

  return `/api/og?${params.toString()}`;
}

function resolveImageUrl(image?: string): string | undefined {
  if (!image) return undefined;
  return image.startsWith("http") ? image : canonicalPublicUrl(image);
}

export function buildPageMetadata(options: PageMetadataOptions): Metadata {
  const canonicalUrl = canonicalPublicUrl(options.path);
  const keywords = options.keywords ?? [...SEO_KEYWORDS];

  const hasCustomImage = Boolean(options.image);
  const imageUrl =
    (hasCustomImage && !options.useDynamicOg ? resolveImageUrl(options.image) : undefined) ??
    canonicalPublicUrl(
      buildOgImageUrl({
        title: options.title,
        description: options.description,
        image: options.image,
      })
    );

  return {
    title: options.title,
    description: options.description,
    keywords,
    alternates: {
      canonical: canonicalUrl,
    },
    robots: options.noIndex ?
      { index: false, follow: false, googleBot: { index: false, follow: false } }
    : { index: true, follow: true },
    openGraph: {
      title: options.title,
      description: options.description,
      url: canonicalUrl,
      siteName: siteConfig.name,
      type: options.type ?? "website",
      locale: "en_US",
      images: [
        {
          url: imageUrl,
          width: options.imageWidth ?? (hasCustomImage ? 800 : 1200),
          height: options.imageHeight ?? (hasCustomImage ? 800 : 630),
          alt: options.imageAlt ?? options.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: options.title,
      description: options.description,
      images: [imageUrl],
    },
  };
}

export function buildNoIndexMetadata(title: string, description?: string): Metadata {
  const resolvedDescription = description ?? `${title} — ${siteConfig.name}`;
  // Private pages must not inherit a homepage canonical.
  return {
    title,
    description: resolvedDescription,
    alternates: {
      canonical: null,
    },
    robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
    openGraph: {
      title,
      description: resolvedDescription,
      siteName: siteConfig.name,
    },
  };
}

/** Public utility pages that should stay crawlable but out of the index. */
export function buildNoIndexFollowMetadata(
  title: string,
  description?: string
): Metadata {
  const resolvedDescription = description ?? `${title} — ${siteConfig.name}`;
  return {
    title,
    description: resolvedDescription,
    alternates: {
      canonical: null,
    },
    robots: { index: false, follow: true, googleBot: { index: false, follow: true } },
    openGraph: {
      title,
      description: resolvedDescription,
      siteName: siteConfig.name,
    },
  };
}

// ─── JSON-LD builders ───────────────────────────────────────────────────────

export type BreadcrumbItem = {
  name: string;
  path: string;
};

export function buildOrganizationJsonLd() {
  const sameAs = configuredSocialProfiles();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: siteConfig.name,
    url: MARKETING_ORIGIN,
    description: siteConfig.description,
    email: siteConfig.author.email,
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

export function buildFaqJsonLd(items: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export function buildWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteConfig.name,
    url: MARKETING_ORIGIN,
    description: siteConfig.description,
    publisher: {
      "@type": "Organization",
      name: siteConfig.name,
      url: MARKETING_ORIGIN,
    },
  };
}

export function buildSoftwareApplicationJsonLd(description: string) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "FaithSouls",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: MARKETING_ORIGIN,
    description,
    offers: [PLANS.starter, PLANS.professional].flatMap((plan) =>
      (["monthly", "yearly"] as const).flatMap((interval) => {
        const price = getActivePlanAmount(plan, interval);
        if (price == null) return [];
        return [
          {
            "@type": "Offer",
            name: `${plan.name} (${interval})`,
            price: String(price),
            priceCurrency: "INR",
            url: `${MARKETING_ORIGIN}/pricing`,
          },
        ];
      })
    ),
  };
}

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: canonicalPublicUrl(item.path),
    })),
  };
}

export function buildArticleJsonLd(options: {
  title: string;
  description: string;
  path: string;
  image?: string;
  author?: string;
  datePublished?: string;
  dateModified?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: options.title,
    description: options.description,
    url: canonicalPublicUrl(options.path),
    image: resolveImageUrl(options.image),
    author: {
      "@type": "Person",
      name: options.author ?? siteConfig.name,
    },
    publisher: {
      "@type": "Organization",
      name: siteConfig.name,
      url: MARKETING_ORIGIN,
    },
    datePublished: options.datePublished,
    dateModified: options.dateModified ?? options.datePublished,
    mainEntityOfPage: canonicalPublicUrl(options.path),
  };
}

export function buildEventJsonLd(options: {
  title: string;
  description: string;
  path: string;
  startDate: string;
  endDate?: string;
  location?: string;
  image?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: options.title,
    description: options.description,
    url: canonicalPublicUrl(options.path),
    startDate: options.startDate,
    endDate: options.endDate,
    image: resolveImageUrl(options.image),
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    eventStatus: "https://schema.org/EventScheduled",
    location: {
      "@type": "Place",
      name: options.location ?? siteConfig.name,
    },
    organizer: {
      "@type": "Organization",
      name: siteConfig.name,
      url: MARKETING_ORIGIN,
    },
  };
}

export function buildMusicRecordingJsonLd(options: {
  title: string;
  description: string;
  path: string;
  image?: string;
  artist?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "MusicRecording",
    name: options.title,
    description: options.description,
    url: canonicalPublicUrl(options.path),
    image: resolveImageUrl(options.image),
    byArtist: {
      "@type": "MusicGroup",
      name: options.artist?.trim() || siteConfig.name,
    },
    inLanguage: ["en", "te"],
  };
}

/** Platform-wide church scope for sitemap and SEO data fetching. */
export const SEO_CHURCH_SCOPE = "";

export const STATIC_SITEMAP_PATHS = [
  { path: "/songs", priority: 0.9, changeFrequency: "daily" as const },
  { path: "/sermons", priority: 0.9, changeFrequency: "daily" as const },
  { path: "/articles", priority: 0.9, changeFrequency: "daily" as const },
  { path: "/books", priority: 0.8, changeFrequency: "daily" as const },
  { path: "/videos", priority: 0.7, changeFrequency: "weekly" as const },
  { path: "/prayer-requests", priority: 0.8, changeFrequency: "daily" as const },
  { path: "/events", priority: 0.8, changeFrequency: "daily" as const },
  { path: "/donations", priority: 0.7, changeFrequency: "weekly" as const },
];
