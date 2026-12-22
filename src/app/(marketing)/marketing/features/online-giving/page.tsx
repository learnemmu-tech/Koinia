import { Banknote, Landmark, QrCode, Smartphone } from "lucide-react";

import { KeepExploring, Note, Photo, PrimaryLink, Ticks } from "@/components/marketing/feature-kit";
import { FinalCta, GivingFlow } from "@/components/marketing/home-sections";
import { MarketingSection, SectionHeading } from "@/components/marketing/marketing-section";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";

export const metadata = buildMarketingMetadata({
  title: "Church Online Giving with UPI and Bank Transfer",
  description:
    "Publish giving campaigns on your church website. Donors pay your church directly by UPI or bank transfer and your team confirms each gift.",
  path: "/features/online-giving",
});

const METHODS = [
  { icon: QrCode, label: "UPI QR code" },
  { icon: Smartphone, label: "UPI ID" },
  { icon: Landmark, label: "Bank transfer" },
];

export default function OnlineGivingPage() {
  return (
    <>
      {/* Hero: a money path diagram that bypasses FaithSouls */}
      <section aria-labelledby="giving-title" className="border-b border-border bg-primary-subtle/50 pb-20 pt-16 sm:pt-24">
        <div className="container">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Online Giving</p>
          <h1 id="giving-title" className="mt-4 max-w-4xl text-balance font-heading text-5xl leading-[1.02] tracking-tight text-foreground sm:text-6xl lg:text-7xl">
            Gifts go from the donor straight to your church.
          </h1>
          <div className="mt-14 flex flex-col items-stretch gap-4 md:flex-row md:items-center">
            <div className="flex-1 rounded-[16px] bg-card p-6 ring-1 ring-border">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Donor</p>
              <p className="mt-1 font-heading text-2xl text-foreground">Pays by UPI or bank transfer</p>
            </div>
            <div aria-hidden="true" className="h-8 w-0.5 self-center bg-primary md:h-0.5 md:w-24" />
            <div className="flex-1 rounded-[16px] bg-foreground p-6 text-background">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-subtle">Your church</p>
              <p className="mt-1 font-heading text-2xl">Receives it in its own account</p>
            </div>
          </div>
          <p className="mt-6 max-w-2xl text-muted-foreground">
            FaithSouls never receives or holds the money. It gives your church a clear giving page and a way to confirm each gift.
          </p>
          <div className="mt-8">
            <PrimaryLink>Start free trial</PrimaryLink>
          </div>
        </div>
      </section>

      {/* Church setup */}
      <MarketingSection labelledBy="setup-title">
        <div className="grid gap-14 lg:grid-cols-[1fr_1fr] lg:items-center">
          <div className="space-y-8">
            <SectionHeading
              id="setup-title"
              eyebrow="For your church"
              title="Set up campaigns. Show how to pay."
              description="Create giving campaigns for what your church is raising for, and choose how donors can pay your church."
            />
            <ul className="grid gap-3 sm:grid-cols-3">
              {METHODS.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-3 rounded-full border border-border-strong px-4 py-3 text-sm font-medium text-foreground">
                  <Icon className="size-5 text-primary" aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
            <Note label="Currency and region">Amounts are in Indian Rupees. UPI is available in India.</Note>
          </div>
          <Photo src="/templates/heritage/giving-fallback.jpg" alt="Church giving page" className="aspect-[4/3] rounded-[200px_18px_200px_18px]" />
        </div>
      </MarketingSection>

      {/* Donor journey */}
      <MarketingSection tone="raised" labelledBy="journey-title">
        <div className="grid gap-12 lg:grid-cols-[0.7fr_1.3fr] lg:gap-20">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <SectionHeading
              id="journey-title"
              eyebrow="The donor journey"
              title="Four steps from giving page to confirmed gift."
              description="Your team stays in the loop on every gift."
            />
          </div>
          <GivingFlow />
        </div>
      </MarketingSection>

      {/* Boundaries */}
      <MarketingSection tone="navy" labelledBy="boundaries-title">
        <SectionHeading id="boundaries-title" dark eyebrow="Clear boundaries" title="What FaithSouls does, and does not do." />
        <div className="mt-12 grid gap-12 md:grid-cols-2">
          <div>
            <p className="mb-5 flex items-center gap-2 font-heading text-2xl text-background">
              <Banknote className="size-6 text-primary-subtle" aria-hidden="true" /> Does
            </p>
            <Ticks
              dark
              items={[
                "Publish your giving campaigns on your website",
                "Show donors your UPI QR code, UPI ID or bank details",
                "Collect the donor's payment reference",
                "Let your team match it and mark the gift as received",
              ]}
            />
          </div>
          <div>
            <p className="mb-5 font-heading text-2xl text-background">Does not</p>
            <ul className="space-y-3 text-background/80">
              <li>Receive or hold church donations</li>
              <li>Offer card payments to churches. They are not available yet.</li>
              <li>Include giving in the free trial</li>
            </ul>
            <p className="mt-6 text-sm text-background/70">Giving is included in the Starter and Pro plans.</p>
          </div>
        </div>
      </MarketingSection>

      <MarketingSection labelledBy="explore-title">
        <h2 id="explore-title" className="font-heading text-3xl text-foreground sm:text-4xl">
          Next
        </h2>
        <div className="mt-8">
          <KeepExploring
            items={[
              { href: "/pricing", label: "Pricing", line: "Giving in Starter and Pro." },
              { href: "/features/church-websites", label: "Church Websites", line: "Where your giving page appears." },
              { href: "/features/events", label: "Events", line: "Gatherings people give toward." },
              { href: "/faq", label: "FAQ", line: "Answers about giving." },
            ]}
          />
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}
