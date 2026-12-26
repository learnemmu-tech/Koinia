import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { legalDocumentRobots } from "../src/legal/publication.ts";
import {
  MARKETING_ORIGIN,
  MARKETING_PUBLIC_PATHS,
  marketingHostDecision,
} from "../src/lib/marketing/host-routing.ts";

const root = process.cwd();

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

const MARKETING_PAGES = [
  { file: "src/app/(marketing)/marketing/page.tsx", path: "/" },
  { file: "src/app/(marketing)/marketing/features/page.tsx", path: "/features" },
  { file: "src/app/(marketing)/marketing/features/events/page.tsx", path: "/features/events" },
  { file: "src/app/(marketing)/marketing/how-it-works/page.tsx", path: "/how-it-works" },
] as const;

function assertMarketingPageIndexable(file: string, path: string) {
  const page = read(file);
  assert.equal(page.includes("buildMarketingMetadata"), true, file);
  assert.equal(page.includes(`path: "${path}"`), true, file);
  assert.equal(page.includes("noIndex"), false, file);
  const metadata = read("src/lib/marketing/metadata.ts");
  assert.equal(metadata.includes("robots: { index: true, follow: true }"), true);
  assert.equal(metadata.includes("alternates: { canonical: url }"), true);
  assert.equal(metadata.includes("MARKETING_ORIGIN"), true);
}

test("homepage is indexable", () => {
  assertMarketingPageIndexable(MARKETING_PAGES[0].file, MARKETING_PAGES[0].path);
});

test("features page is indexable", () => {
  assertMarketingPageIndexable(MARKETING_PAGES[1].file, MARKETING_PAGES[1].path);
});

test("features/events page is indexable", () => {
  assertMarketingPageIndexable(MARKETING_PAGES[2].file, MARKETING_PAGES[2].path);
});

test("how-it-works page is indexable", () => {
  assertMarketingPageIndexable(MARKETING_PAGES[3].file, MARKETING_PAGES[3].path);
});

test("published public legal pages follow the selected indexing policy", () => {
  assert.deepEqual(legalDocumentRobots("published"), { index: true, follow: true });
  assert.deepEqual(legalDocumentRobots("current_text"), { index: false, follow: true });
  const page = read("src/app/legal/[slug]/page.tsx");
  assert.equal(page.includes("legalDocumentRobots(document.publication)"), true);
  const legalIndex = read("src/app/legal/page.tsx");
  assert.equal(legalIndex.includes("index: true, follow: true"), true);
});

test("dashboard routes remain noindex", () => {
  const seo = read("src/lib/seo.ts");
  assert.equal(seo.includes("robots: { index: false, follow: false, googleBot: { index: false, follow: false } }"), true);
  assert.equal(read("src/app/(root)/dashboard/layout.tsx").includes("buildNoIndexMetadata"), true);
  assert.equal(read("next.config.ts").includes('"/dashboard/:path*"'), true);
});

test("admin and super-admin routes remain noindex", () => {
  const config = read("next.config.ts");
  assert.equal(config.includes('"/admin/:path*"'), true);
  assert.equal(config.includes('"/super-admin/:path*"'), true);
  assert.equal(read("src/app/(super-admin)/super-admin/layout.tsx").includes("buildNoIndexMetadata"), true);
});

test("authentication and onboarding routes remain noindex", () => {
  const config = read("next.config.ts");
  for (const path of ['"/signin/:path*"', '"/signup/:path*"', '"/onboarding/:path*"', '"/auth/:path*"']) {
    assert.equal(config.includes(path), true, path);
  }
  assert.equal(read("src/app/(firebase-auth)/layout.tsx").includes("buildNoIndexMetadata"), true);
  assert.equal(read("src/app/(onboarding)/layout.tsx").includes("buildNoIndexMetadata"), true);
});

test("private application routes remain protected", () => {
  const middleware = read("src/middleware.ts");
  assert.equal(middleware.includes('"/settings"'), true);
  assert.equal(middleware.includes("isWorkspaceRoute(pathname)"), true);
  assert.equal(middleware.includes("isSuperAdminPath(pathname)"), true);
  const robots = read("src/app/robots.ts");
  assert.equal(robots.includes('"/dashboard"'), true);
  assert.equal(robots.includes('"/super-admin"'), true);
});

test("public marketing pages use the correct absolute canonical URL", () => {
  const metadata = read("src/lib/marketing/metadata.ts");
  assert.equal(metadata.includes("path === \"/\" ? MARKETING_ORIGIN : `${MARKETING_ORIGIN}${path}`"), true);
  for (const page of MARKETING_PAGES) {
    assert.equal(read(page.file).includes(`path: "${page.path}"`), true, page.file);
  }
});

test("main marketing canonicals use https://www.faithsouls.com", () => {
  assert.equal(MARKETING_ORIGIN, "https://www.faithsouls.com");
  const seo = read("src/lib/seo.ts");
  assert.equal(seo.includes("return MARKETING_ORIGIN"), true);
  assert.equal(seo.includes("canonical: canonicalUrl"), true);
});

test("apex and www domain behavior is consistent", () => {
  assert.deepEqual(
    marketingHostDecision({
      hostname: "faithsouls.com",
      pathname: "/features",
      search: "",
      appOrigin: MARKETING_ORIGIN,
      nodeEnv: "production",
    }),
    { action: "redirect", location: "https://www.faithsouls.com/features" }
  );
  assert.deepEqual(
    marketingHostDecision({
      hostname: "www.faithsouls.com",
      pathname: "/features",
      search: "",
      appOrigin: MARKETING_ORIGIN,
      nodeEnv: "production",
    }),
    { action: "rewrite", pathname: "/marketing/features" }
  );
});

test("HTTP marketing redirects target the HTTPS www origin", () => {
  const decision = marketingHostDecision({
    hostname: "faithsouls.com",
    pathname: "/",
    search: "",
    appOrigin: MARKETING_ORIGIN,
    nodeEnv: "production",
  });
  assert.equal(decision.action, "redirect");
  if (decision.action === "redirect") {
    assert.equal(decision.location.startsWith("https://www.faithsouls.com"), true);
  }
});

test("trailing-slash behavior is consistent", () => {
  assert.deepEqual(
    marketingHostDecision({
      hostname: "www.faithsouls.com",
      pathname: "/pricing/",
      search: "",
      appOrigin: MARKETING_ORIGIN,
      nodeEnv: "production",
    }),
    { action: "rewrite", pathname: "/marketing/pricing" }
  );
  const config = read("next.config.ts");
  assert.equal(config.includes('source: "/lander/"'), true);
});

test("church custom-domain canonicals remain correct", () => {
  const paths = read("src/lib/templates/paths.ts");
  assert.equal(paths.includes("export function churchCanonicalPath"), true);
  assert.equal(paths.includes("return value;"), true);
  assert.equal(paths.includes("return churchWebsitePath(slug);"), true);
  const metadata = read("src/lib/templates/church-page-metadata.ts");
  assert.equal(metadata.includes("model.website.canonicalUrl"), true);
  assert.equal(metadata.includes("https://www.faithsouls.com"), false);
  const layout = read("src/app/(church-site)/c/[slug]/layout.tsx");
  assert.equal(layout.includes("churchCanonicalPath"), true);
  assert.equal(layout.includes("model.website.canonicalUrl"), true);
  const domainService = read("src/lib/custom-domains/domain-service.ts");
  assert.equal(domainService.includes("canonicalUrl: `https://${hostname}`"), true);
});

test("sitemap contains intended canonical public URLs only", () => {
  const sitemap = read("src/app/sitemap.ts");
  assert.equal(sitemap.includes("MARKETING_ORIGIN"), true);
  assert.equal(sitemap.includes("https://faithsouls.com"), false);
  assert.equal(sitemap.includes("/dashboard"), false);
  assert.equal(sitemap.includes("/signin"), false);
  assert.equal(sitemap.includes("/lander"), false);
  assert.equal(sitemap.includes('reviewStatus === "published"'), true);
  assert.equal(sitemap.includes("/search"), false);
  assert.equal(sitemap.includes("/donations/success"), false);
  assert.equal(sitemap.includes("catalogIndexEntry"), true);
  assert.equal(sitemap.includes("songs.length > 0"), true);
});

test("noindex pages are excluded from the sitemap", () => {
  const sitemap = read("src/app/sitemap.ts");
  for (const path of [
    "/dashboard",
    "/super-admin",
    "/signin",
    "/signup",
    "/onboarding",
    "/settings",
    "/search",
    "/donations/success",
  ]) {
    assert.equal(sitemap.includes(path), false, path);
  }
});

test("important public pages are included", () => {
  for (const path of ["/", "/features", "/features/events", "/how-it-works", "/pricing"]) {
    assert.equal((MARKETING_PUBLIC_PATHS as readonly string[]).includes(path), true, path);
  }
  const sitemap = read("src/app/sitemap.ts");
  assert.equal(sitemap.includes("MARKETING_PUBLIC_PATHS"), true);
  assert.equal(sitemap.includes("/legal"), true);
});

test("robots.txt allows public marketing pages", () => {
  const robots = read("src/app/robots.ts");
  assert.equal(robots.includes('allow: "/"'), true);
  assert.equal(robots.includes('"/features"'), false);
  assert.equal(robots.includes('"/how-it-works"'), false);
  assert.equal(robots.includes("`${MARKETING_ORIGIN}/sitemap.xml`"), true);
});

test("private routes retain their existing protections", () => {
  const robots = read("src/app/robots.ts");
  for (const path of ["/dashboard", "/super-admin", "/signin", "/onboarding", "/api/"]) {
    assert.equal(robots.includes(`"${path}"`), true, path);
  }
  const config = read("next.config.ts");
  assert.equal(config.includes("X-Robots-Tag"), true);
  assert.equal(config.includes('"/dashboard/:path*"'), true);
});

test("legacy /lander URL permanently redirects to the public homepage", () => {
  const config = read("next.config.ts");
  assert.equal(config.includes('source: "/lander"'), true);
  assert.equal(config.includes('destination: "/"'), true);
  assert.match(config, /source: "\/lander"[\s\S]*permanent: true/);
  assert.equal(read("src/app/sitemap.ts").includes("/lander"), false);
});

test("chosen /lander strategy does not keep a parking-page canonical", () => {
  const notFound = read("src/app/not-found.tsx");
  assert.equal(notFound.includes("canonical: null"), true);
  assert.equal(notFound.includes("index: false"), true);
});

test("root layout does not publish a homepage canonical for every route", () => {
  const layout = read("src/app/layout.tsx");
  assert.equal(layout.includes("canonical: canonicalPublicOrigin()"), false);
  assert.equal(layout.includes("url: canonicalPublicOrigin()"), false);
  assert.equal(layout.includes("metadataBase: new URL(canonicalPublicOrigin())"), true);
});

test("search and donation receipt pages are noindex without a homepage canonical", () => {
  const search = read("src/app/(root)/search/page.tsx");
  const success = read("src/app/(root)/donations/success/page.tsx");
  const seo = read("src/lib/seo.ts");
  assert.equal(search.includes("buildNoIndexFollowMetadata"), true);
  assert.equal(success.includes("buildNoIndexFollowMetadata"), true);
  assert.equal(seo.includes("index: false, follow: true"), true);
  assert.equal(seo.includes("canonical: null"), true);
});

test("legal document Open Graph URLs use the document canonical", () => {
  const page = read("src/app/legal/[slug]/page.tsx");
  assert.equal(page.includes("url: canonical"), true);
  assert.equal(page.includes("alternates: { canonical }"), true);
});

test("catalogue loading routes keep introductory headings", () => {
  for (const file of [
    "src/app/(root)/songs/loading.tsx",
    "src/app/(root)/sermons/loading.tsx",
    "src/app/(root)/articles/loading.tsx",
    "src/app/(root)/books/loading.tsx",
    "src/app/(root)/events/loading.tsx",
    "src/app/(root)/donations/(catalog)/loading.tsx",
    "src/app/(root)/prayer-requests/(wall)/loading.tsx",
  ]) {
    assert.equal(read(file).includes("CatalogRouteLoading"), true, file);
  }
});

test("anonymous platform prayer requests use the public content query", () => {
  const page = read("src/app/(root)/prayer-requests/(wall)/page.tsx");
  assert.equal(page.includes("tenantOnly"), false);
  assert.equal(page.includes("resolvePageContentQuery()"), true);
});

test("Razorpay-related integrations are not broken by the lander redirect", () => {
  const payments = [
    read("src/lib/payments/razorpay-provider.ts"),
    read("src/app/api/webhooks/razorpay/route.ts"),
    read("src/components/subscription/razorpay-subscription-button.tsx"),
  ].join("\n");
  assert.equal(payments.includes("/lander"), false);
  assert.equal(
    marketingHostDecision({
      hostname: "faithsouls.com",
      pathname: "/api/webhooks/razorpay",
      search: "",
      appOrigin: MARKETING_ORIGIN,
      nodeEnv: "production",
    }).action,
    "none"
  );
});
