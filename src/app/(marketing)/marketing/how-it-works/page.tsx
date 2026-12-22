import Image from "next/image";

import { KeepExploring, Note, PrimaryLink } from "@/components/marketing/feature-kit";
import { FinalCta } from "@/components/marketing/home-sections";
import { MarketingSection } from "@/components/marketing/marketing-section";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";

export const metadata = buildMarketingMetadata({
  title: "How FaithSouls Works for Your Church",
  description:
    "Create your FaithSouls account, set up your church, choose Signature, Heritage or Parish, then publish your website and invite your members.",
  path: "/how-it-works",
});

const TEMPLATES = [
  ["Signature", "/templates/signature/preview.svg"],
  ["Heritage", "/templates/heritage/preview.svg"],
  ["Parish", "/templates/parish/preview.svg"],
] as const;

const STEPS = [
  {
    title: "Create your account",
    body: "Sign up with your email address. You do not need payment details to start.",
  },
  {
    title: "Set up your church",
    body: "Add your church name and essential details through the guided setup.",
  },
  {
    title: "Choose your website template",
    body: "Pick Signature, Heritage or Parish. Your website is hosted by FaithSouls on every plan.",
  },
  {
    title: "Publish and invite",
    body: "Publish your church website, then invite your members to join your workspace.",
  },
];

export default function HowItWorksPage() {
  return (
    <>
      <MarketingSection className="!pb-10" labelledBy="how-title">
        <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-24">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">How it works</p>
            <h1 id="how-title" className="mt-4 text-balance font-heading text-5xl leading-[1.03] tracking-tight text-foreground sm:text-6xl">
              From sign-up to a <span className="text-primary">live church website.</span>
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-muted-foreground">
              Four steps, with no complicated technical setup. Add the rest of your ministry whenever you are ready.
            </p>
            <div className="mt-8">
              <PrimaryLink>Launch your church website free</PrimaryLink>
            </div>
          </div>

          <ol className="space-y-20">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <p className="font-heading text-7xl leading-none text-primary/25 sm:text-8xl">{index + 1}</p>
                <h2 className="mt-2 font-heading text-3xl text-foreground sm:text-4xl">{step.title}</h2>
                <p className="mt-3 max-w-lg text-lg leading-relaxed text-muted-foreground">{step.body}</p>
                {index === 2 ? (
                  <ul className="mt-8 grid gap-4 sm:grid-cols-3">
                    {TEMPLATES.map(([name, src]) => (
                      <li key={name}>
                        <div className="relative aspect-[3/2] overflow-hidden rounded-lg border border-border bg-muted">
                          <Image src={src} alt={`${name} template preview`} fill unoptimized sizes="(min-width: 640px) 15vw, 100vw" className="object-cover" />
                        </div>
                        <p className="mt-2 font-medium text-foreground">{name}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {index === 0 ? (
                  <div className="mt-6">
                    <Note label="Free to start">No payment details are needed to sign up.</Note>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </MarketingSection>

      <MarketingSection tone="raised" labelledBy="after-title">
        <h2 id="after-title" className="font-heading text-3xl text-foreground sm:text-4xl">
          After your website is live
        </h2>
        <div className="mt-8">
          <KeepExploring
            items={[
              { href: "/features/ministry-media", label: "Add your ministry content", line: "Songs, sermons, articles, videos and books." },
              { href: "/features/church-community", label: "Welcome your members", line: "Groups, prayer requests and chat." },
              { href: "/features/events", label: "Publish your first event", line: "Registration on the Pro plan." },
              { href: "/features/online-giving", label: "Open giving", line: "UPI and bank transfer, direct to your church." },
            ]}
          />
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}
