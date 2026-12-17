import type { Metadata } from "next";

import { MARKETING_ORIGIN } from "@/lib/marketing/host-routing";

export function marketingUrl(path: string): string {
  return path === "/" ? MARKETING_ORIGIN : `${MARKETING_ORIGIN}${path}`;
}

/** Metadata for apex marketing pages. Canonicals always use https://faithsouls.com. */
export function buildMarketingMetadata(options: {
  title: string;
  description: string;
  path: string;
  /** Use the title as-is instead of the root `%s | FaithSouls` template. */
  absoluteTitle?: boolean;
}): Metadata {
  const url = marketingUrl(options.path);
  const ogImage = `${MARKETING_ORIGIN}/api/og?${new URLSearchParams({
    title: options.title,
    description: options.description,
  }).toString()}`;

  return {
    metadataBase: new URL(MARKETING_ORIGIN),
    title: options.absoluteTitle ? { absolute: options.title } : options.title,
    description: options.description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      locale: "en_US",
      url,
      siteName: "FaithSouls",
      title: options.title,
      description: options.description,
      images: [{ url: ogImage, width: 1200, height: 630, alt: options.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: options.title,
      description: options.description,
      images: [ogImage],
    },
  };
}
