import Link from "next/link";
import { Facebook, Instagram, Linkedin, Youtube, type LucideIcon } from "lucide-react";

import { MarketingWordmark } from "@/components/marketing/marketing-wordmark";
import { MARKETING_SOCIAL_LINKS } from "@/config/marketing";
import { LEGAL_IDENTITY } from "@/legal/identity";

const linkClass =
  "inline-block rounded-sm text-base text-[#705D50] transition-all duration-200 hover:translate-x-0.5 hover:text-[#D85D2D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D85D2D]/50";

const SOCIALS: { key: keyof typeof MARKETING_SOCIAL_LINKS; label: string; icon: LucideIcon }[] = [
  { key: "instagram", label: "FaithSouls on Instagram", icon: Instagram },
  { key: "facebook", label: "FaithSouls on Facebook", icon: Facebook },
  { key: "linkedin", label: "FaithSouls on LinkedIn", icon: Linkedin },
  { key: "youtube", label: "FaithSouls on YouTube", icon: Youtube },
];

type FooterLink = { label: string; href: string; external?: boolean };

const COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Platform",
    links: [
      { label: "Features", href: "/features" },
      { label: "How It Works", href: "/how-it-works" },
      { label: "Pricing", href: "/pricing" },
      { label: "FAQ", href: "/faq" },
    ],
  },
  {
    title: "Solutions",
    links: [
      { label: "For Pastors", href: "/features#for-pastors" },
      { label: "For Administrators", href: "/features#for-administrators" },
      { label: "For Ministry Leaders", href: "/features#for-ministry-leaders" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms of Service", href: "/legal/terms", external: true },
      { label: "Privacy Policy", href: "/legal/privacy", external: true },
      { label: "Cookie Policy", href: "/legal/cookies", external: true },
      { label: "Security", href: "/legal/security", external: true },
      { label: "Legal Center", href: "/legal", external: true },
    ],
  },
];

export function MarketingFooter() {
  return (
    <footer className="bg-[#FFF8F0] text-[#24211F]">
      <div className="container grid gap-14 py-16 sm:py-20 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)] lg:gap-24 lg:py-24">
        <div className="space-y-5 lg:border-r lg:border-[#E8D5C4] lg:pr-12">
          <MarketingWordmark className="text-4xl" />
          <p className="max-w-[20rem] text-balance text-base leading-relaxed text-[#705D50]">
            Your Church. Your Community. One Connected Platform.
          </p>
          <ul className="flex gap-3 pt-2">
            {SOCIALS.map(({ key, label, icon: Icon }) => {
              const href = MARKETING_SOCIAL_LINKS[key];
              const base =
                "flex size-10 items-center justify-center rounded-full bg-[#FCEBDD] text-[#705D50] transition-all duration-200";
              return (
                <li key={key}>
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                      className={`${base} hover:-translate-y-0.5 hover:bg-[#D85D2D] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D85D2D]/50`}
                    >
                      <Icon className="size-[1.1rem]" aria-hidden="true" />
                    </a>
                  ) : (
                    // No URL configured yet: shown for layout, but not a link.
                    <span role="img" aria-label={`${label} (link not configured)`} className={`${base} opacity-70`}>
                      <Icon className="size-[1.1rem]" aria-hidden="true" />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-4 lg:gap-x-10">
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#D85D2D]">{column.title}</h2>
              <ul className="mt-6 space-y-4">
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
      <div className="container">
        <div className="border-t border-[#E8D5C4] py-8 text-[0.8rem] leading-relaxed text-[#705D50]">
          <p>
            © {new Date().getFullYear()} {LEGAL_IDENTITY.operatorName}. FaithSouls is operated by{" "}
            {LEGAL_IDENTITY.operatorName}.
          </p>
        </div>
      </div>
    </footer>
  );
}


