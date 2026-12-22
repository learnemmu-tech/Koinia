"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { LocaleSwitcher } from "@/components/i18n/locale-switcher";
import { MarketingWordmark } from "@/components/marketing/marketing-wordmark";
import { LEGAL_IDENTITY } from "@/legal/identity";
import { LEGAL_CENTER_PATH, MEMBER_LEGAL_NAV, legalDocumentPath } from "@/legal/paths";
import { legalHref, legalReturnLabel, safeLegalReturnTo } from "@/legal/return-to";
import { cn } from "@/lib/utils";

const HEADER_LINKS = [
  { href: LEGAL_CENTER_PATH, label: "Legal Center" },
  ...MEMBER_LEGAL_NAV.map((item) => ({ href: legalDocumentPath(item.slug), label: item.label })),
];

const FOOTER_LINKS = [
  { href: LEGAL_CENTER_PATH, label: "Legal Center" },
  { href: legalDocumentPath("privacy"), label: "Privacy Policy" },
  { href: legalDocumentPath("privacy-rights"), label: "Privacy Requests" },
  { href: legalDocumentPath("security"), label: "Security & Trust" },
];

const focusRing =
  "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card";

export function LegalCenterChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const returnTo = safeLegalReturnTo(useSearchParams().get("returnTo"));
  const backLabel = legalReturnLabel(returnTo);

  return (
    // `auth-light` keeps the public legal pages on the light FaithSouls tokens.
    <div className="legal-center auth-light flex min-h-svh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between px-5 sm:px-8 md:h-16 md:flex-nowrap md:justify-start">
          <div className="flex h-14 items-center gap-3 md:h-full">
            <MarketingWordmark />
          </div>
          <nav
            aria-label="Legal"
            className="order-last -mx-5 flex w-[calc(100%+2.5rem)] justify-between gap-4 overflow-x-auto whitespace-nowrap border-t border-border px-5 text-[13px] sm:-mx-8 sm:w-[calc(100%+4rem)] sm:justify-start sm:gap-7 sm:px-8 sm:text-sm md:order-none md:mx-0 md:ml-10 md:h-full md:w-auto md:border-t-0 md:px-0"
          >
            {HEADER_LINKS.map((link) => {
              const current = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={legalHref(link.href, returnTo)}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:h-full",
                    current
                      ? "border-primary font-medium text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="md:ml-auto">
            <LocaleSwitcher />
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1120px] flex-1 px-5 pb-20 pt-8 sm:px-8 sm:pt-10">
        {backLabel && returnTo ? (
          <Link
            href={returnTo}
            className={cn(
              "legal-back mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline-offset-4 hover:underline",
              focusRing
            )}
          >
            <ArrowLeft className="size-4" aria-hidden />
            {backLabel}
          </Link>
        ) : null}
        {children}
      </div>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-5 py-8 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div>
            <MarketingWordmark className="text-lg" />
            <p className="mt-1.5 text-sm text-muted-foreground">
              Operated by {LEGAL_IDENTITY.operatorName} ·{" "}
              <a
                href={`mailto:${LEGAL_IDENTITY.contactEmail}`}
                className={cn("underline-offset-4 hover:underline", focusRing)}
              >
                {LEGAL_IDENTITY.contactEmail}
              </a>
            </p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {FOOTER_LINKS.map((link) => (
              <Link
                key={link.href}
                href={legalHref(link.href, returnTo)}
                className={cn("text-muted-foreground hover:text-foreground", focusRing)}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
