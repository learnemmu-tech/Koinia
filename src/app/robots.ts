import type { MetadataRoute } from "next";
import { headers } from "next/headers";

import {
  MARKETING_ORIGIN,
  RETIRED_APP_HOST,
  isMarketingApexHost,
  isMarketingWwwHost,
  isSharedMarketingHost,
} from "@/lib/marketing/host-routing";
import { canonicalPublicOrigin } from "@/lib/seo";

const APP_DISALLOW = [
  "/admin",
  "/admin-panel",
  "/dashboard",
  "/admin-secret-xyz789",
  "/profile",
  "/profile/",
  "/settings",
  "/favorites",
  "/signin",
  "/signup",
  "/forgot-password",
  "/onboarding",
  "/super-admin",
  "/auth/",
  "/marketing",
  "/api/",
];

function requestHostname(host: string): string {
  return host.trim().toLowerCase().replace(/:\d+$/, "");
}

/** Platform marketing/app hosts, including the retired app subdomain. */
function isPlatformSeoHost(host: string): boolean {
  const hostname = requestHostname(host);
  return (
    isMarketingApexHost(host) ||
    isMarketingWwwHost(host) ||
    isSharedMarketingHost(host) ||
    hostname === RETIRED_APP_HOST
  );
}

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host") ?? "";
  // Apex redirects to www. Its robots policy must match the canonical host
  // so private routes are not advertised as crawlable on faithsouls.com.
  if (isPlatformSeoHost(host)) {
    return {
      rules: [
        {
          userAgent: "*",
          allow: "/",
          disallow: APP_DISALLOW,
        },
      ],
      sitemap: `${MARKETING_ORIGIN}/sitemap.xml`,
      host: "www.faithsouls.com",
    };
  }

  // Church custom domains keep their own host. Never emit the retired app subdomain.
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: APP_DISALLOW,
      },
    ],
    sitemap: `${canonicalPublicOrigin()}/sitemap.xml`,
    host: requestHostname(host) || canonicalPublicOrigin(),
  };
}
