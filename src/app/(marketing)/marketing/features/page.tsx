import Image from "next/image";
import { Check } from "lucide-react";

import { DomainStages, FinalCta, GivingFlow, TemplateArt } from "@/components/marketing/home-sections";
import { MarketingSection, PageHero, ProBadge } from "@/components/marketing/marketing-section";
import { MARKETING_FEATURES, MARKETING_SOLUTIONS, type MarketingFeature } from "@/config/marketing";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";
import { listTemplateManifests } from "@/lib/templates/registry";
import { cn } from "@/lib/utils";

export const metadata = buildMarketingMetadata({
  title: "Features",
  description:
    "Church websites, songs, sermons, articles, videos, members, groups, prayer requests, events, giving, custom domains, and Shepherd AI in FaithSouls.",
  path: "/features",
});

function feature(id: string): MarketingFeature {
  const found = MARKETING_FEATURES.find((item) => item.id === id);
  if (!found) throw new Error(`Unknown marketing feature: ${id}`);
  return found;
}

function FeatureFacts({ item, dark = false }: { item: MarketingFeature; dark?: boolean }) {
  const label = cn("text-xs font-semibold uppercase tracking-[0.16em]", dark ? "text-primary-subtle" : "text-primary");
  const body = dark ? "text-background/75" : "text-muted-foreground";
  return (
    <dl className={cn("grid gap-6 border-t pt-8 sm:grid-cols-2", dark ? "border-background/15" : "border-border")}>
      <div>
        <dt className={label}>What it does</dt>
        <dd className={cn("mt-2 leading-relaxed", body)}>{item.description}</dd>
      </div>
      <div>
        <dt className={label}>Who benefits</dt>
        <dd className={cn("mt-2 leading-relaxed", body)}>{item.audience}</dd>
      </div>
      <div>
        <dt className={label}>How it helps</dt>
        <dd className={cn("mt-2 leading-relaxed", body)}>{item.outcome}</dd>
      </div>
      <div>
        <dt className={label}>Plan</dt>
        <dd className={cn("mt-2 leading-relaxed", body)}>{item.note ?? "Available on every plan, within plan limits."}</dd>
      </div>
    </dl>
  );
}

function FeatureTitle({ item, dark = false }: { item: MarketingFeature; dark?: boolean }) {
  return (
    <div className="space-y-4">
      <p className={cn("flex flex-wrap items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em]", dark ? "text-primary-subtle" : "text-primary")}>
        {item.eyebrow}
        {item.pro ? <ProBadge dark={dark} /> : null}
      </p>
      <h2
        id={`${item.id}-title`}
        className={cn("text-balance font-heading text-3xl leading-[1.1] tracking-tight sm:text-4xl", dark ? "text-background" : "text-foreground")}
      >
        {item.title}
      </h2>
    </div>
  );
}

function PointList({ points, dark = false }: { points: string[]; dark?: boolean }) {
  return (
    <ul className="space-y-3">
      {points.map((point) => (
        <li key={point} className={cn("flex gap-3", dark ? "text-background/85" : "text-foreground")}>
          <Check className={cn("mt-0.5 size-5 shrink-0", dark ? "text-primary-subtle" : "text-success")} aria-hidden="true" />
          <span>{point}</span>
        </li>
      ))}
    </ul>
  );
}

function PhotoPanel({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return (
    <div className={cn("relative min-h-[18rem] overflow-hidden rounded-[10px] bg-muted", className)}>
      <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 45vw, 100vw" className="object-cover" />
    </div>
  );
}

export default function MarketingFeaturesPage() {
  const templates = listTemplateManifests().filter((template) => template.implemented);
  const website = feature("website");
  const content = feature("content");
  const community = feature("community");
  const events = feature("events");
  const giving = feature("giving");
  const domains = feature("domains");
  const shepherd = feature("shepherd-ai");

  return (
    <>
      <PageHero
        id="features-title"
        eyebrow="Features"
        title="Everything your church needs online, in one place"
        description="Everything below is available in FaithSouls today, within the limits of your plan. Pro-only features are marked."
      >
        <nav aria-label="Feature categories">
          <ul className="flex flex-wrap gap-2">
            {MARKETING_FEATURES.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="inline-flex min-h-touch items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.eyebrow}
                  {item.pro ? <span className="text-xs text-primary">Pro</span> : null}
                </a>
              </li>
            ))}
            <li>
              <a
                href="#solutions"
                className="inline-flex min-h-touch items-center rounded-full border border-dashed border-border-strong px-4 text-sm font-medium text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Solutions by role
              </a>
            </li>
          </ul>
        </nav>
      </PageHero>

      {/* Church website: template previews across the top */}
      <MarketingSection id={website.id} tone="white" labelledBy={`${website.id}-title`}>
        <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <FeatureTitle item={website} />
          <PointList points={website.points} />
        </div>
        <ul className="mt-12 grid gap-5 sm:grid-cols-3">
          {templates.map((template) => (
            <li key={template.id}>
              <TemplateArt id={template.id} name={template.name} />
              <p className="mt-3 font-heading text-lg text-foreground">{template.name}</p>
              <p className="text-sm text-muted-foreground">{template.description}</p>
            </li>
          ))}
        </ul>
        <div className="mt-12">
          <FeatureFacts item={website} />
        </div>
      </MarketingSection>

      {/* Ministry content: photo left, text right */}
      <MarketingSection id={content.id} labelledBy={`${content.id}-title`}>
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <PhotoPanel src="/templates/heritage/library-fallback.jpg" alt="An open Bible on a wooden desk in a library" />
          <div className="space-y-8">
            <FeatureTitle item={content} />
            <PointList points={content.points} />
            <FeatureFacts item={content} />
          </div>
        </div>
      </MarketingSection>

      {/* Community: text left, stacked photos right */}
      <MarketingSection id={community.id} tone="raised" labelledBy={`${community.id}-title`}>
        <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div className="space-y-8">
            <FeatureTitle item={community} />
            <PointList points={community.points} />
            <FeatureFacts item={community} />
          </div>
          <div className="grid gap-4">
            <PhotoPanel src="/templates/heritage/community-chat.jpg" alt="Church members talking together over coffee" />
            <PhotoPanel src="/templates/heritage/community-prayer.jpg" alt="Hands folded in prayer over an open Bible" className="min-h-[12rem]" />
          </div>
        </div>
      </MarketingSection>

      {/* Events: plan comparison panels */}
      <MarketingSection id={events.id} labelledBy={`${events.id}-title`}>
        <div className="mx-auto max-w-4xl space-y-10">
          <FeatureTitle item={events} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-[10px] border border-border bg-card p-7">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Every plan</p>
              <h3 className="mt-2 font-heading text-xl text-foreground">Publish events</h3>
              <p className="mt-2 text-sm text-muted-foreground">Upcoming and past events on your church website, within plan limits.</p>
            </div>
            <div className="rounded-[10px] border border-primary/40 bg-primary-subtle p-7">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Pro plan</p>
              <h3 className="mt-2 font-heading text-xl text-foreground">Take registrations</h3>
              <p className="mt-2 text-sm text-foreground/80">Signed-in members register with their email and receive a confirmation.</p>
            </div>
          </div>
          <FeatureFacts item={events} />
        </div>
      </MarketingSection>

      {/* Giving: flow diagram */}
      <MarketingSection id={giving.id} tone="white" labelledBy={`${giving.id}-title`}>
        <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <div className="space-y-8">
            <FeatureTitle item={giving} />
            <PointList points={giving.points} />
          </div>
          <GivingFlow />
        </div>
        <div className="mt-12">
          <FeatureFacts item={giving} />
        </div>
      </MarketingSection>

      {/* Custom domains: connection stages */}
      <MarketingSection id={domains.id} labelledBy={`${domains.id}-title`}>
        <div className="space-y-10">
          <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16">
            <FeatureTitle item={domains} />
            <PointList points={domains.points} />
          </div>
          <div className="rounded-[10px] border border-border bg-card p-7 sm:p-9">
            <DomainStages className="lg:grid-cols-5 lg:gap-0" />
          </div>
          <FeatureFacts item={domains} />
        </div>
      </MarketingSection>

      {/* Shepherd AI: navy */}
      <MarketingSection id={shepherd.id} tone="navy" labelledBy={`${shepherd.id}-title`}>
        <div className="grid gap-10 lg:grid-cols-[auto_1fr] lg:gap-16">
          <Image
            src="/icons/shepherd-ai-256.webp"
            alt="Shepherd AI emblem"
            width={256}
            height={256}
            className="size-32 rounded-full sm:size-40"
          />
          <div className="space-y-8">
            <FeatureTitle item={shepherd} dark />
            <PointList points={shepherd.points} dark />
            <FeatureFacts item={shepherd} dark />
          </div>
        </div>
      </MarketingSection>

      {/* Solutions by role */}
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
              <PointList points={[...solution.points]} />
            </article>
          ))}
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}
