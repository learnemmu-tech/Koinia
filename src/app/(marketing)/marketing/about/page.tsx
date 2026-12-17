import Image from "next/image";
import Link from "next/link";

import { FinalCta } from "@/components/marketing/home-sections";
import { MarketingSection, PageHero, SectionHeading } from "@/components/marketing/marketing-section";
import { MARKETING_CONTACT_EMAIL } from "@/config/marketing";
import { REGISTRY } from "@/legal/placeholders";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";

export const metadata = buildMarketingMetadata({
  title: "About",
  description:
    "FaithSouls is a church platform for websites, ministry content, members, and events, operated by Future Block LLP in Hyderabad, India.",
  path: "/about",
});

const PRINCIPLES = [
  {
    title: "Publish once",
    body: "What you add in your dashboard appears on your church website. No second system to keep up to date.",
  },
  {
    title: "Gifts belong to the church",
    body: "Giving goes directly to your church by UPI or bank transfer. FaithSouls does not receive or hold donations.",
  },
  {
    title: "Honest about what's ready",
    body: "We label Pro features and coming-soon features clearly, so you know what you are paying for.",
  },
];

export default function MarketingAboutPage() {
  return (
    <>
      <PageHero
        id="about-title"
        eyebrow="About FaithSouls"
        title="Built for churches and the people who serve them"
        description="FaithSouls helps churches establish their digital presence, publish ministry content, connect with members, and manage church activities from one place."
      />

      <MarketingSection labelledBy="who-title">
        <div className="grid gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-20">
          <div className="space-y-6">
            <SectionHeading id="who-title" eyebrow="Who we serve" title="Pastors, administrators, and ministry leaders" />
            <div className="space-y-4 text-lg leading-relaxed text-muted-foreground">
              <p>
                Church teams use FaithSouls to run their church website, share sermons and worship
                songs, organise events, and stay connected with their congregation.
              </p>
              <p>
                We serve churches in India and beyond. Some capabilities, such as UPI giving and
                pricing in Indian Rupees, are designed for churches in India.
              </p>
            </div>
          </div>
          <div className="relative aspect-[4/5] overflow-hidden rounded-[10px] bg-muted">
            <Image
              src="/templates/parish/defaults/about.webp"
              alt="A pastor warmly greeting a church member"
              fill
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="object-cover"
            />
          </div>
        </div>
      </MarketingSection>

      <MarketingSection tone="white" labelledBy="principles-title">
        <SectionHeading id="principles-title" eyebrow="How we work" title="What guides the product" />
        <ol className="mt-12 grid gap-10 md:grid-cols-3">
          {PRINCIPLES.map((item, index) => (
            <li key={item.title} className="border-t-2 border-primary pt-6">
              <span className="font-heading text-sm text-primary">{String(index + 1).padStart(2, "0")}</span>
              <h3 className="mt-3 font-heading text-2xl text-foreground">{item.title}</h3>
              <p className="mt-3 leading-relaxed text-muted-foreground">{item.body}</p>
            </li>
          ))}
        </ol>
      </MarketingSection>

      <MarketingSection labelledBy="company-title">
        <div className="grid gap-10 rounded-[14px] border border-border bg-card p-7 sm:p-10 lg:grid-cols-[0.8fr_1.2fr]">
          <SectionHeading id="company-title" eyebrow="Company" title="Who operates FaithSouls" />
          <div>
            <dl className="divide-y divide-border">
              {[
                ["Operated by", `${REGISTRY.tradingName}`],
                ["LLPIN", REGISTRY.llpin],
                ["Location", "Hyderabad, Telangana, India"],
              ].map(([term, value]) => (
                <div key={term} className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr]">
                  <dt className="font-medium text-foreground">{term}</dt>
                  <dd className="text-muted-foreground">{value}</dd>
                </div>
              ))}
              <div className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr]">
                <dt className="font-medium text-foreground">Contact</dt>
                <dd>
                  <a href={`mailto:${MARKETING_CONTACT_EMAIL}`} className="text-primary underline-offset-4 hover:underline">
                    {MARKETING_CONTACT_EMAIL}
                  </a>
                </dd>
              </div>
            </dl>
            <p className="mt-6 text-sm text-muted-foreground">
              Read our{" "}
              <a href="/legal" className="text-primary underline-offset-4 hover:underline">
                legal documents
              </a>{" "}
              or{" "}
              <Link href="/contact" className="text-primary underline-offset-4 hover:underline">
                get in touch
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
