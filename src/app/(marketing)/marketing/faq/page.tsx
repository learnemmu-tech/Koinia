import Link from "next/link";

import { FinalCta } from "@/components/marketing/home-sections";
import { MarketingFaq } from "@/components/marketing/marketing-faq";
import { MarketingSection, PageHero } from "@/components/marketing/marketing-section";
import { JsonLd } from "@/components/seo/json-ld";
import { MARKETING_FAQ, MARKETING_FAQ_GROUPS } from "@/config/marketing";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";
import { buildFaqJsonLd } from "@/lib/seo";

export const metadata = buildMarketingMetadata({
  title: "FaithSouls FAQ for Churches",
  description:
    "Answers about the FaithSouls free trial, church websites, members, events, custom domains, online giving, and pricing.",
  path: "/faq",
});

export default function MarketingFaqPage() {
  return (
    <>
      <JsonLd data={buildFaqJsonLd([...MARKETING_FAQ])} />
      <PageHero
        id="faq-page-title"
        eyebrow="FAQ"
        title="Frequently asked questions"
        description="Everything you need to know before starting FaithSouls for your church."
      />
      <MarketingSection tone="white">
        <div className="grid gap-12 lg:grid-cols-[14rem_1fr] lg:gap-16">
          <nav aria-label="FAQ topics" className="lg:pt-2">
            <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
              {MARKETING_FAQ_GROUPS.map((group) => (
                <li key={group.id}>
                  <a
                    href={`#${group.id}`}
                    className="inline-flex min-h-touch items-center rounded-full border border-border px-4 text-sm text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:rounded-md lg:border-0 lg:px-3"
                  >
                    {group.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="space-y-14">
            {MARKETING_FAQ_GROUPS.map((group) => (
              <section key={group.id} id={group.id} aria-labelledby={`${group.id}-title`} className="scroll-mt-24">
                <h2 id={`${group.id}-title`} className="font-heading text-2xl text-foreground">
                  {group.title}
                </h2>
                <div className="mt-4">
                  <MarketingFaq items={group.items} />
                </div>
              </section>
            ))}
            <p className="text-muted-foreground">
              Still have a question?{" "}
              <Link href="/contact" className="text-primary underline-offset-4 hover:underline">
                Contact our team
              </Link>
              .
            </p>
          </div>
        </div>
      </MarketingSection>
      <FinalCta />
    </>
  );
}
