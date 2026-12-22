import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";

import { GhostLink, Photo, PrimaryLink } from "@/components/marketing/feature-kit";
import { FinalCta } from "@/components/marketing/home-sections";
import { MarketingSection, SectionHeading } from "@/components/marketing/marketing-section";
import { MARKETING_SOLUTIONS } from "@/config/marketing";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";

export const metadata = buildMarketingMetadata({
  title: "Church Website, Content, Community, and Giving Features",
  description:
    "Explore FaithSouls features for church websites, sermons and worship songs, members, events, online giving, and Shepherd AI in one workspace.",
  path: "/features",
});

const AREAS = [
  {
    href: "/features/church-websites",
    name: "Church Websites",
    line: "The public face of your church, on Signature, Heritage or Parish, with your own domain on Pro.",
    connects: "Shows everything else you publish.",
  },
  {
    href: "/features/ministry-media",
    name: "Ministry & Media",
    line: "Worship songs, sermons, articles, videos and books, published once.",
    connects: "Fills your website and serves your members.",
  },
  {
    href: "/features/church-community",
    name: "Church Community",
    line: "Members, groups, prayer requests and chat.",
    connects: "Turns website visitors into a congregation.",
  },
  {
    href: "/features/events",
    name: "Events",
    line: "Publish gatherings, take registrations on Pro, and invite other churches.",
    connects: "Reaches your members and your website.",
  },
  {
    href: "/features/online-giving",
    name: "Online Giving",
    line: "Campaigns paid by UPI or bank transfer straight to your church.",
    connects: "Lives on your website, confirmed by your team.",
  },
  {
    href: "/features/shepherd-ai",
    name: "Shepherd AI",
    line: "An assistant for sermon prep, Bible study and ministry questions.",
    connects: "Supports the content you go on to publish.",
  },
];

export default function MarketingFeaturesPage() {
  return (
    <>
      {/* Hero: split typographic with a photo column */}
      <section aria-labelledby="features-title" className="border-b border-border pb-0 pt-16 sm:pt-24">
        <div className="container grid items-end gap-12 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="pb-16">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">The FaithSouls platform</p>
            <h1 id="features-title" className="mt-4 text-balance font-heading text-5xl leading-[1.02] tracking-tight text-foreground sm:text-6xl lg:text-7xl">
              One platform for the whole life of your church.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
              Your website, ministry content, members, events, giving and Shepherd AI share one workspace. What you publish once shows up
              where your people look for it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <PrimaryLink>Start free trial</PrimaryLink>
              <GhostLink href="/how-it-works">How it works</GhostLink>
            </div>
          </div>
          <Photo
            src="/templates/parish/hero.jpg"
            alt="A church cross at sunrise"
            className="hidden h-[26rem] rounded-t-[200px] lg:block"
            sizes="35vw"
          />
        </div>
      </section>

      {/* Index of areas */}
      <MarketingSection labelledBy="areas-title">
        <SectionHeading
          id="areas-title"
          eyebrow="Explore by area"
          title="Each part has its own page, and they work together."
          description="Open an area to see how it works, who uses it, and what each plan includes."
        />
        <ul className="mt-14 divide-y divide-border border-y border-border">
          {AREAS.map((area) => (
            <li key={area.href}>
              <Link
                href={area.href}
                className="group grid gap-3 py-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:grid-cols-[1fr_1.2fr_0.9fr_auto] lg:items-center lg:gap-10"
              >
                <span className="font-heading text-3xl text-foreground transition-colors group-hover:text-primary sm:text-4xl">{area.name}</span>
                <span className="leading-relaxed text-muted-foreground">{area.line}</span>
                <span className="text-sm font-medium text-primary">{area.connects}</span>
                <ArrowUpRight className="hidden size-6 text-primary transition-transform duration-300 group-hover:-translate-y-1 group-hover:translate-x-1 lg:block" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </MarketingSection>

      {/* Solutions by role (anchors used by navigation) */}
      <MarketingSection id="solutions" tone="raised" labelledBy="solutions-title">
        <div className="max-w-3xl space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Solutions</p>
          <h2 id="solutions-title" className="text-balance font-heading text-3xl tracking-tight text-foreground sm:text-4xl">
            How FaithSouls serves each role in your church
          </h2>
        </div>
        <div className="mt-12 divide-y divide-border border-y border-border">
          {MARKETING_SOLUTIONS.map((solution) => (
            <article
              key={solution.id}
              id={solution.id}
              aria-labelledby={`${solution.id}-title`}
              className="grid scroll-mt-24 gap-6 py-10 lg:grid-cols-[0.6fr_1fr_1fr] lg:gap-12"
            >
              <p className="font-heading text-xl text-primary">{solution.audience}</p>
              <h3 id={`${solution.id}-title`} className="font-heading text-2xl text-foreground">
                {solution.title}
              </h3>
              <ul className="space-y-3">
                {solution.points.map((point) => (
                  <li key={point} className="flex gap-3 text-foreground">
                    <Check className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}
