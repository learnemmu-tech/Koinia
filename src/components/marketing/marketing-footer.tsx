import Link from "next/link";

import { MarketingWordmark } from "@/components/marketing/marketing-wordmark";
import { MARKETING_CONTACT_EMAIL, MARKETING_SIGN_IN_URL, MARKETING_START_TRIAL_URL } from "@/config/marketing";
import { REGISTRY } from "@/legal/placeholders";

const linkClass =
  "rounded-sm text-sm text-background/70 transition-colors hover:text-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-subtle";

type FooterLink = { label: string; href: string; external?: boolean };

const COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Platform",
    links: [
      { label: "Features", href: "/features" },
      { label: "Website templates", href: "/#templates" },
      { label: "Pricing", href: "/pricing" },
      { label: "Coming soon", href: "/#coming-soon" },
    ],
  },
  {
    title: "Solutions",
    links: [
      { label: "For pastors", href: "/features#for-pastors" },
      { label: "For administrators", href: "/features#for-administrators" },
      { label: "For ministry leaders", href: "/features#for-ministry-leaders" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
      { label: "FAQ", href: "/faq" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms of Service", href: "/legal/terms", external: true },
      { label: "Privacy Policy", href: "/legal/privacy", external: true },
      { label: "Legal Center", href: "/legal", external: true },
    ],
  },
];

export function MarketingFooter() {
  return (
    <footer className="bg-foreground text-background">
      <div className="container grid gap-12 py-16 lg:grid-cols-[1.2fr_2fr] lg:py-20">
        <div className="space-y-5">
          <MarketingWordmark className="text-2xl text-background focus-visible:ring-offset-foreground" />
          <p className="max-w-xs text-background/70">Your Church. Your Community. One Connected Platform.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <a className="font-medium text-primary-subtle underline-offset-4 hover:underline" href={MARKETING_START_TRIAL_URL}>
              Start free trial
            </a>
            <a className={linkClass} href={MARKETING_SIGN_IN_URL}>
              Sign in
            </a>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-4">
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title} className="space-y-4">
              <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-background">{column.title}</h2>
              <ul className="space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.href}>
                    {link.external ? (
                      <a className={linkClass} href={link.href}>
                        {link.label}
                      </a>
                    ) : (
                      <Link className={linkClass} href={link.href}>
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-background/10">
        <div className="container flex flex-col gap-2 py-6 text-xs text-background/60 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {REGISTRY.tradingName}. FaithSouls is operated by {REGISTRY.tradingName},
            Hyderabad, India.
          </p>
          <a className="hover:text-background" href={`mailto:${MARKETING_CONTACT_EMAIL}`}>
            {MARKETING_CONTACT_EMAIL}
          </a>
        </div>
      </div>
    </footer>
  );
}
