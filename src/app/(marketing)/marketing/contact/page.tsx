import Link from "next/link";
import { Mail } from "lucide-react";

import { MarketingContactForm } from "@/components/marketing/marketing-contact-form";
import { MarketingSection, PageHero } from "@/components/marketing/marketing-section";
import { MARKETING_CONTACT_EMAIL } from "@/config/marketing";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";

export const metadata = buildMarketingMetadata({
  title: "Contact the FaithSouls Team",
  description:
    "Questions about FaithSouls for your church? Send a message about setup, plans, or getting started, or email the team.",
  path: "/contact",
});

const TOPICS = [
  { title: "Getting started", body: "Questions about setting up your church or choosing a template." },
  { title: "Plans and billing", body: "Pricing, the free trial, or changing your plan." },
  { title: "Pro+ and Enterprise", body: "Register interest in plans that are coming soon." },
];

export default function MarketingContactPage() {
  return (
    <>
      <PageHero
        id="contact-title"
        eyebrow="Contact"
        title="Talk to the FaithSouls team"
        description="Ask about features, pricing, or getting your church started. We read every message."
      />
      <MarketingSection tone="white" className="pt-14 sm:pt-16 lg:pt-20">
        <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <aside className="space-y-10">
            <div className="rounded-[10px] bg-foreground p-7 text-background">
              <Mail className="size-6 text-primary-subtle" aria-hidden="true" />
              <h2 className="mt-4 font-heading text-xl">Email us</h2>
              <a
                href={`mailto:${MARKETING_CONTACT_EMAIL}`}
                className="mt-2 block break-all text-lg text-primary-subtle underline-offset-4 hover:underline"
              >
                {MARKETING_CONTACT_EMAIL}
              </a>
              <p className="mt-4 text-sm text-background/70">
                Already using FaithSouls? Email us from the address on your account so we can find
                your church quickly.
              </p>
            </div>
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">We can help with</h2>
              <ul className="mt-4 divide-y divide-border border-y border-border">
                {TOPICS.map((topic) => (
                  <li key={topic.title} className="py-4">
                    <p className="font-medium text-foreground">{topic.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{topic.body}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-sm text-muted-foreground">
                Looking for a quick answer? Try the{" "}
                <Link href="/faq" className="text-primary underline-offset-4 hover:underline">
                  FAQ
                </Link>
                .
              </p>
            </div>
          </aside>
          <div>
            <h2 className="font-heading text-2xl text-foreground">Send a message</h2>
            <div className="mt-6">
              <MarketingContactForm />
            </div>
          </div>
        </div>
      </MarketingSection>
    </>
  );
}
