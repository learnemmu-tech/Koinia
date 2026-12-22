import Link from "next/link";

import {
  FinalCta,
  HomeCommunity,
  HomeContentBento,
  HomeEvents,
  HomeGiving,
  HomeHero,
  HomeHowItWorks,
  HomeShepherd,
} from "@/components/marketing/home-sections";
import { PlatformShowcase } from "@/components/marketing/platform-showcase";
import { MarketingFaq } from "@/components/marketing/marketing-faq";
import { MarketingSection, SectionHeading } from "@/components/marketing/marketing-section";
import { JsonLd } from "@/components/seo/json-ld";
import { MARKETING_FAQ } from "@/config/marketing";
import { MARKETING_ORIGIN } from "@/lib/marketing/host-routing";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";
import { buildOrganizationJsonLd } from "@/lib/seo";
import { PLANS } from "@/lib/subscription/plans";

const DESCRIPTION =
  "FaithSouls gives your church a professional website, a home for sermons and worship songs, and simple tools for events, members, and community, all from one dashboard.";

export const metadata = buildMarketingMetadata({
  title: "FaithSouls — Church Website, Ministry Content & Community Platform",
  description: DESCRIPTION,
  path: "/",
  absoluteTitle: true,
});

function softwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "FaithSouls",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: MARKETING_ORIGIN,
    description: DESCRIPTION,
    offers: [PLANS.starter, PLANS.professional].map((plan) => ({
      "@type": "Offer",
      name: `${plan.name} (monthly)`,
      price: String(plan.monthlyPrice),
      priceCurrency: "INR",
    })),
  };
}

export default function MarketingHomePage() {
  return (
    <>
      <JsonLd
        data={[
          buildOrganizationJsonLd(),
          { "@context": "https://schema.org", "@type": "WebSite", name: "FaithSouls", url: MARKETING_ORIGIN },
          softwareApplicationJsonLd(),
        ]}
      />
      <HomeHero />
      <PlatformShowcase />
      <HomeContentBento />
      <HomeCommunity />
      <HomeEvents />
      <HomeGiving />
      <HomeShepherd />
      <HomeHowItWorks />

      <MarketingSection id="faq" labelledBy="faq-title">
        <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <SectionHeading
            id="faq-title"
            number="12"
            eyebrow="FAQ"
            title="Questions churches ask"
            description={
              <>
                More answers on our{" "}
                <Link href="/faq" className="text-primary underline-offset-4 hover:underline">
                  FAQ page
                </Link>
                .
              </>
            }
          />
          <MarketingFaq items={MARKETING_FAQ.slice(0, 6)} />
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}

