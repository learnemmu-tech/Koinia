import type { MetadataRoute } from "next";
import { headers } from "next/headers";

import {
  MARKETING_ORIGIN,
  isMarketingApexHost,
  isMarketingWwwHost,
} from "@/lib/marketing/host-routing";
import { absoluteUrl } from "@/lib/utils";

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

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host") ?? "";
  if (isMarketingApexHost(host)) {
    return {
      rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
      sitemap: `${MARKETING_ORIGIN}/sitemap.xml`,
      host: MARKETING_ORIGIN,
    };
  }

  const canonical = isMarketingWwwHost(host);
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: APP_DISALLOW,
      },
    ],
    sitemap: canonical ? `${MARKETING_ORIGIN}/sitemap.xml` : absoluteUrl("/sitemap.xml"),
    host: canonical ? MARKETING_ORIGIN : absoluteUrl("/"),
  };
}
