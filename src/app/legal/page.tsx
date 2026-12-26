import type { Metadata } from "next";
import { Suspense } from "react";

import { LegalIndexList } from "@/components/legal/legal-index-list";
import { LEGAL_IDENTITY } from "@/legal/identity";
import { LEGAL_CENTER_GROUPS } from "@/legal/paths";
import { LEGAL_PRESENTATION } from "@/legal/presentation";
import { MARKETING_ORIGIN } from "@/lib/marketing/host-routing";

export const metadata: Metadata = {
  title: "Legal Center",
  description:
    "FaithSouls Terms of Service, Privacy Policy, billing, donations, security, and related documents.",
  alternates: { canonical: `${MARKETING_ORIGIN}/legal` },
  robots: { index: true, follow: true },
  openGraph: {
    title: "Legal Center",
    description:
      "FaithSouls Terms of Service, Privacy Policy, billing, donations, security, and related documents.",
    url: `${MARKETING_ORIGIN}/legal`,
    siteName: "FaithSouls",
    type: "website",
  },
};

export default function LegalCenterPage() {
  return (
    <>
      <header className="border-b border-border pb-10 pt-4 sm:pb-14 sm:pt-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">FaithSouls Legal</p>
        <h1 className="mt-4 font-heading text-4xl font-semibold tracking-tight sm:text-6xl">Legal Center</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          Find the agreements, privacy information, and service policies for {LEGAL_IDENTITY.productName},
          the church platform operated by {LEGAL_IDENTITY.operatorName}.
        </p>
        <p className="mt-6 text-sm text-muted-foreground">
          Last updated {LEGAL_IDENTITY.lastUpdatedDisplay}
        </p>
      </header>

      {LEGAL_CENTER_GROUPS.map((group, index) => {
        const headingId = `legal-category-${index + 1}`;
        return (
          <section
            key={group.title}
            aria-labelledby={headingId}
            className="grid gap-5 border-b border-border py-10 last:border-b-0 last:pb-0 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10 lg:py-12"
          >
            <div>
              <h2 id={headingId} className="font-heading text-xl font-semibold tracking-tight">
                {group.title}
              </h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{group.description}</p>
            </div>
            <Suspense fallback={null}>
              <LegalIndexList
                documents={group.slugs.map((slug) => ({
                  slug,
                  title: LEGAL_PRESENTATION[slug].title,
                  summary: LEGAL_PRESENTATION[slug].blurb,
                }))}
              />
            </Suspense>
          </section>
        );
      })}
    </>
  );
}
