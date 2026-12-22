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
import { buildMarketingMetadata } from "@/lib/marketing/metadata";
import { buildSoftwareApplicationJsonLd } from "@/lib/seo";

const DESCRIPTION =
  "FaithSouls helps churches run a professional website, publish sermons and worship songs, and manage events, members, and giving from one dashboard.";

export const metadata = buildMarketingMetadata({
  title: "FaithSouls — Church Management and Digital Ministry Platform",
  description: DESCRIPTION,
  path: "/",
  absoluteTitle: true,
});

export default function MarketingHomePage() {
  return (
    <>
      <JsonLd data={buildSoftwareApplicationJsonLd(DESCRIPTION)} />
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

