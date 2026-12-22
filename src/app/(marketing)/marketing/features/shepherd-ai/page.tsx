import Image from "next/image";

import { Frame, KeepExploring, Note, PrimaryLink } from "@/components/marketing/feature-kit";
import { FinalCta } from "@/components/marketing/home-sections";
import { MarketingSection, SectionHeading } from "@/components/marketing/marketing-section";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";

export const metadata = buildMarketingMetadata({
  title: "Shepherd AI for Sermon Preparation and Bible Study",
  description:
    "Shepherd AI helps with sermon preparation, Bible study, faith questions, prayer and ministry guidance, and using FaithSouls. It is an AI assistant, not a pastor.",
  path: "/features/shepherd-ai",
});

const ASKS = [
  { area: "Sermon preparation", ask: "Build a clear outline with Scripture." },
  { area: "Short messages", ask: "Prepare a ten-minute message quickly." },
  { area: "Bible study", ask: "Shape a small-group study plan." },
  { area: "Bible characters", ask: "Explore a life and a leadership lesson." },
  { area: "Prayer and ministry guidance", ask: "Think through how to care for someone." },
  { area: "Using FaithSouls", ask: "Ask how to do something in your workspace." },
];

export default function ShepherdAiPage() {
  return (
    <>
      {/* Hero: centered, interface first */}
      <section aria-labelledby="shepherd-title" className="border-b border-border bg-[radial-gradient(70%_60%_at_50%_0%,hsl(var(--primary-subtle)),transparent)] pb-20 pt-16 text-center sm:pt-24">
        <div className="container">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Shepherd AI</p>
          <h1 id="shepherd-title" className="mx-auto mt-4 max-w-3xl text-balance font-heading text-5xl leading-[1.03] tracking-tight text-foreground sm:text-6xl">
            A companion for Scripture, faith and ministry.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Built into your FaithSouls workspace, so a first draft of your study is a question away.
          </p>
          <div className="mt-8 flex justify-center">
            <PrimaryLink>Start free trial</PrimaryLink>
          </div>
          <Frame
            title="Shepherd AI · FaithSouls workspace"
            caption="Screenshot of the Shepherd AI workspace. Personal details removed."
            className="mx-auto mt-14 max-w-5xl text-left"
          >
            <Image
              src="/images/marketing/shepherd-ai-workspace.png"
              alt="The Shepherd AI page in a FaithSouls workspace, with suggestions such as Prepare a Sermon, 10-Minute Message, Bible Study and Bible Character"
              width={1024}
              height={486}
              sizes="(min-width: 1024px) 64rem, 100vw"
              className="h-auto w-full"
            />
          </Frame>
        </div>
      </section>

      {/* What to ask: oversized typographic list, no cards */}
      <MarketingSection labelledBy="asks-title">
        <SectionHeading
          id="asks-title"
          eyebrow="What you can ask"
          title="Start from a suggestion, or ask your own question."
        />
        <dl className="mt-14 grid gap-x-16 gap-y-10 md:grid-cols-2">
          {ASKS.map((item) => (
            <div key={item.area}>
              <dt className="font-heading text-3xl text-foreground">{item.area}</dt>
              <dd className="mt-2 text-muted-foreground">{item.ask}</dd>
            </div>
          ))}
        </dl>
      </MarketingSection>

      {/* Responsible use */}
      <MarketingSection tone="navy" labelledBy="responsible-title">
        <div className="grid gap-12 lg:grid-cols-[1fr_1fr] lg:gap-20">
          <SectionHeading
            id="responsible-title"
            dark
            eyebrow="Used with judgement"
            title="Support for the shepherd. Never the shepherd."
          />
          <div className="space-y-8">
            <p className="text-lg leading-relaxed text-background/80">
              Shepherd AI is an AI assistant, not a pastor or a source of divine revelation. Review what it suggests against Scripture and
              your own discernment before you teach or counsel from it.
            </p>
            <Note dark label="Plans">
              Shepherd AI is focused on faith and ministry topics. Usage depends on your plan. See Pricing for details.
            </Note>
          </div>
        </div>
      </MarketingSection>

      <MarketingSection labelledBy="explore-title">
        <h2 id="explore-title" className="font-heading text-3xl text-foreground sm:text-4xl">
          Put it to work
        </h2>
        <div className="mt-8">
          <KeepExploring
            items={[
              { href: "/features/ministry-media", label: "Ministry & Media", line: "Publish what you prepare." },
              { href: "/features/church-community", label: "Church Community", line: "Care for the people you serve." },
              { href: "/pricing", label: "Pricing", line: "Shepherd AI usage by plan." },
              { href: "/faq", label: "FAQ", line: "Common questions." },
            ]}
          />
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}
