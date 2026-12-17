import type { MetadataRoute } from "next";
import { headers } from "next/headers";

import { MARKETING_ORIGIN, isMarketingApexHost } from "@/lib/marketing/host-routing";
import { absoluteUrl } from "@/lib/utils";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host") ?? "";
  if (isMarketingApexHost(host)) {
    return {
      rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
      sitemap: `${MARKETING_ORIGIN}/sitemap.xml`,
      host: MARKETING_ORIGIN,
    };
  }

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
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
        ],
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: absoluteUrl("/"),
  };
}
