import Image from "next/image";

import { GhostLink, KeepExploring, Note, PrimaryLink, Ticks } from "@/components/marketing/feature-kit";
import { DomainStages, FinalCta, TemplateArt } from "@/components/marketing/home-sections";
import { MarketingSection, ProBadge, SectionHeading } from "@/components/marketing/marketing-section";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";
import { listTemplateManifests } from "@/lib/templates/registry";

export const metadata = buildMarketingMetadata({
  title: "Church Website Builder with Templates and Custom Domains",
  description:
    "Choose Signature, Heritage, or Parish, publish pages from your dashboard, and connect your own domain on the Pro plan.",
  path: "/features/church-websites",
});

const PAGES = ["Sermons", "Events", "Ministries", "Articles", "Videos", "Giving", "Prayer", "Contact"];

export default function ChurchWebsitesPage() {
  const templates = listTemplateManifests().filter((template) => template.implemented);

  return (
    <>
      {/* Full-bleed photographic hero */}
      <section aria-labelledby="websites-title" className="relative isolate overflow-hidden bg-foreground text-background">
        <Image
          src="/templates/parish/hero.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="-z-20 object-cover opacity-60"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-foreground via-foreground/80 to-foreground/10" />
        <div className="container py-24 sm:py-32 lg:py-40">
          <div className="max-w-2xl space-y-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-subtle">Church websites</p>
            <h1 id="websites-title" className="text-balance font-heading text-5xl leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
              A church website that fills itself from your ministry.
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-background/80">
              Every FaithSouls church gets a public website. Pick a template, add your details, and your pages show the sermons, events,
              ministries and articles you publish from your dashboard.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <PrimaryLink dark>Start free trial</PrimaryLink>
              <GhostLink href="#custom-domains" dark>
                Custom domains
              </GhostLink>
            </div>
          </div>
        </div>
      </section>

      {/* Templates: staggered, unequal columns */}
      <MarketingSection labelledBy="templates-title">
        <SectionHeading
          id="templates-title"
          eyebrow="Templates"
          title="Three looks. One source of content."
          description="Signature, Heritage and Parish are built into FaithSouls. Switching the look never means re-entering your content."
        />
        <ul className="mt-14 grid gap-10 md:grid-cols-3 md:items-start">
          {templates.map((template, index) => (
            <li key={template.id} className={index === 1 ? "md:mt-16" : index === 2 ? "md:mt-6" : ""}>
              <TemplateArt id={template.id} name={template.name} className={index === 1 ? "aspect-[3/4]" : "aspect-[4/5]"} />
              <p className="mt-5 font-heading text-2xl text-foreground">{template.name}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{template.description}</p>
            </li>
          ))}
        </ul>
      </MarketingSection>

      {/* What the site contains / how it is managed */}
      <MarketingSection tone="raised" labelledBy="manage-title">
        <div className="grid gap-14 lg:grid-cols-[1fr_1.1fr] lg:gap-24">
          <div className="space-y-8">
            <SectionHeading
              id="manage-title"
              eyebrow="Manage and publish"
              title="Edit in the dashboard. Your website follows."
              description="You do not maintain a second site. Content you publish in your workspace appears on the matching website page."
            />
            <Note label="Hosting">Your website is hosted by FaithSouls on every plan, with a FaithSouls address.</Note>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Pages your website can show</p>
            <ul className="mt-5 flex flex-wrap gap-x-8 gap-y-3 font-heading text-3xl text-foreground sm:text-4xl">
              {PAGES.map((page) => (
                <li key={page}>{page}</li>
              ))}
            </ul>
            <Ticks
              className="mt-10"
              items={[
                "Add your church's details and pick a template when you set up your workspace",
                "Keep items as drafts until you are ready to publish them",
                "Sermons, events, ministries and articles you publish appear on your website",
              ]}
            />
          </div>
        </div>
      </MarketingSection>

      {/* Custom domains on navy */}
      <MarketingSection id="custom-domains" tone="navy" labelledBy="domains-title">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading
            id="domains-title"
            dark
            eyebrow="Custom domains"
            title={
              <>
                Your church, at <span className="text-primary-subtle">your own address</span>
              </>
            }
            description="Connect a domain your church already owns. FaithSouls shows the DNS records to add, then checks DNS and SSL before the domain goes live."
          />
          <ProBadge dark />
        </div>
        <DomainStages className="mt-14 [&_h3]:text-background [&_p]:text-background/70 lg:grid-cols-5 lg:gap-0" />
        <div className="mt-12 max-w-2xl">
          <Note dark label="You will need">
            A domain you own and access to its DNS settings. If you connect more than one domain, you choose the primary one. Custom
            domains are part of the Pro plan.
          </Note>
        </div>
      </MarketingSection>

      <MarketingSection labelledBy="explore-title">
        <h2 id="explore-title" className="font-heading text-3xl text-foreground sm:text-4xl">
          Fill your website
        </h2>
        <div className="mt-8">
          <KeepExploring
            items={[
              { href: "/features/ministry-media", label: "Ministry & Media", line: "The sermons and songs your pages show." },
              { href: "/features/events", label: "Events", line: "Upcoming gatherings on your website." },
              { href: "/features/online-giving", label: "Online Giving", line: "A giving page paid directly to your church." },
              { href: "/how-it-works", label: "How it works", line: "From sign-up to a live website." },
            ]}
          />
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}
