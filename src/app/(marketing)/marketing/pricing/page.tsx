import { FinalCta } from "@/components/marketing/home-sections";
import { MarketingPlanComparison, MarketingPricingCards } from "@/components/marketing/marketing-pricing";
import { MarketingSection, PageHero, SectionHeading } from "@/components/marketing/marketing-section";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";
import { TRIAL_DURATION_DAYS } from "@/lib/subscription/trial";

export const metadata = buildMarketingMetadata({
  title: "Church Software Pricing for Starter and Pro",
  description: `Compare FaithSouls plans for your church. Start with a ${TRIAL_DURATION_DAYS}-day free trial, then choose Starter or Pro. Paid plans can be billed monthly or yearly in Indian Rupees.`,
  path: "/pricing",
});

export default function MarketingPricingPage() {
  return (
    <>
      <PageHero
        id="pricing-page-title"
        eyebrow="Pricing"
        title="Plans that grow with your church"
        description={`Start with a ${TRIAL_DURATION_DAYS}-day free trial. No payment details are needed to begin. Paid plans can be billed monthly or yearly. Prices exclude GST.`}
      >
        <MarketingPricingCards />
      </PageHero>
      <MarketingSection id="compare" tone="white" labelledBy="compare-title">
        <SectionHeading
          id="compare-title"
          eyebrow="Compare"
          title="Every plan, side by side"
          description="Event registration and custom domains are included in Pro. Coming soon means the capability is not available to purchase yet. Scroll sideways on smaller screens to compare every column."
        />
        <div className="mt-12 pb-24">
          <MarketingPlanComparison />
        </div>
      </MarketingSection>
      <FinalCta />
    </>
  );
}
