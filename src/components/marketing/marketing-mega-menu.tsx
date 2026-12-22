"use client";

import Image from "next/image";
import { ArrowRight, ArrowUpRight } from "lucide-react";

import { NavHref } from "@/components/marketing/marketing-nav-href";
import { MARKETING_NAV_ICONS } from "@/components/marketing/marketing-nav-icons";
import { MarketingSolutionsMegaMenu } from "@/components/marketing/marketing-solutions-mega-menu";
import {
  MARKETING_FEATURES,
  MARKETING_SOLUTIONS,
  type MarketingNavLink,
} from "@/config/marketing";

type Promo = {
  image: string;
  imageAlt: string;
  /** Image focal point so the crop keeps the subject. */
  position: string;
  eyebrow: string;
  title: string;
  description: string;
  href: string;
  cta: string;
};

/** Existing copy only. Each panel matches its menu, not Pricing. */
const PROMOS: Record<string, Promo> = {
  Platform: {
    image: "/templates/heritage/hero-fallback.jpg",
    imageAlt: "Church sanctuary",
    position: "50% 40%",
    eyebrow: "How it works",
    title: "From sign-up to a live church website.",
    description: "Sign up with your email. No payment details needed.",
    href: "/how-it-works",
    cta: "How it works",
  },
  Features: {
    image: "/templates/parish/hero.jpg",
    imageAlt: "Church cross at sunrise",
    position: "50% 35%",
    eyebrow: MARKETING_FEATURES[0].eyebrow,
    title: MARKETING_FEATURES[0].title,
    description: MARKETING_FEATURES[0].summary,
    href: "/features/church-websites",
    cta: MARKETING_FEATURES[0].eyebrow,
  },
  Solutions: {
    image: "/templates/heritage/featured-sermon.jpg",
    imageAlt: "Church ministry gathering",
    position: "50% 40%",
    eyebrow: MARKETING_SOLUTIONS[0].audience,
    title: MARKETING_SOLUTIONS[0].title,
    description: MARKETING_SOLUTIONS[0].points[0],
    href: "/features#for-pastors",
    cta: MARKETING_SOLUTIONS[0].audience,
  },
  Resources: {
    image: "/templates/heritage/library-fallback.jpg",
    imageAlt: "Ministry library",
    position: "50% 45%",
    eyebrow: "FAQ",
    title: "Answers about plans, giving, and setup.",
    description: "More answers on the FAQ page.",
    href: "/faq",
    cta: "FAQ",
  },
};

/**
 * Column groupings over existing MARKETING_NAV items. Any item not listed is
 * appended to the last column so nothing can be dropped.
 */
const GROUPS: Record<string, { heading: string; hrefs: string[] }[]> = {
  Platform: [
    { heading: "The platform", hrefs: ["/features"] },
    { heading: "Setup", hrefs: ["/how-it-works"] },
  ],
  Features: [
    {
      heading: "Website and content",
      hrefs: [
        "/features/church-websites",
        "/features/ministry-media",
        "/features/church-websites#custom-domains",
      ],
    },
    {
      heading: "Serve your people",
      hrefs: [
        "/features/church-community",
        "/features/events",
        "/features/online-giving",
        "/features/shepherd-ai",
      ],
    },
  ],
  Solutions: [{ heading: "By role", hrefs: [] }],
  Resources: [
    { heading: "Learn", hrefs: ["/faq", "/pricing#compare"] },
    { heading: "Legal", hrefs: ["/legal", "/legal/terms", "/legal/privacy"] },
  ],
};

function buildColumns(menuLabel: string, items: MarketingNavLink[]) {
  const defs = GROUPS[menuLabel] ?? [{ heading: menuLabel, hrefs: [] }];
  const used = new Set<string>();
  const columns = defs.map((def) => {
    const links = def.hrefs
      .map((href) => items.find((item) => item.href === href))
      .filter((item): item is MarketingNavLink => Boolean(item));
    links.forEach((item) => used.add(item.href));
    return { heading: def.heading, links };
  });
  const rest = items.filter((item) => !used.has(item.href));
  columns[columns.length - 1].links.push(...rest);
  return columns.filter((column) => column.links.length > 0);
}

/** Content-aware panel widths. */
const MENU_WIDTH: Record<string, string> = {
  Platform: "58rem",
  Features: "62rem",
  Solutions: "56rem",
  Resources: "52rem",
};

const eyebrowClass = "text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground";

export function MarketingMegaMenu({
  menuLabel,
  items,
}: {
  menuLabel: string;
  items: MarketingNavLink[];
}) {
  if (menuLabel === "Solutions") {
    return <MarketingSolutionsMegaMenu items={items} />;
  }

  const columns = buildColumns(menuLabel, items);
  const promo = PROMOS[menuLabel];
  const colCount = Math.max(columns.length, 1);

  return (
    <div
      className="flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-y-auto overflow-x-hidden bg-card lg:flex-row"
      style={{ width: `min(${MENU_WIDTH[menuLabel] ?? "58rem"}, calc(100vw - 3rem))` }}
    >
      <nav
        aria-label={menuLabel}
        className="grid min-w-0 flex-1 gap-y-6 p-3 md:p-4"
        style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
      >
        {columns.map((column, index) => (
          <div
            key={column.heading}
            className={index > 0 ? "border-l border-border/70 pl-4 pr-1" : colCount > 1 ? "pr-4" : ""}
          >
            <p className={`${eyebrowClass} px-3 pb-2 pt-2`}>{column.heading}</p>
            <ul className={colCount === 1 ? "grid gap-x-2 gap-y-0.5 sm:grid-cols-3" : "space-y-0.5"}>
              {column.links.map((item) => {
                const Icon = MARKETING_NAV_ICONS[item.href];
                return (
                  <li key={item.href}>
                    <NavHref
                      href={item.href}
                      className="group flex h-full items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-primary-subtle/60 focus-visible:bg-primary-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary transition-colors group-hover:bg-card group-focus-visible:bg-card">
                        {Icon ? <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1 text-[13.5px] font-semibold leading-5 text-foreground">
                          {item.label}
                          <ArrowRight
                            className="size-3.5 -translate-x-1 text-primary opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
                            aria-hidden
                          />
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                          {item.description}
                        </span>
                      </span>
                    </NavHref>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {promo ?
        <div className="hidden w-[19rem] shrink-0 p-3 pl-0 lg:block">
          <NavHref
            href={promo.href}
            className="group/promo relative flex h-full min-h-[15rem] flex-col justify-end overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            <Image
              src={promo.image}
              alt={promo.imageAlt}
              fill
              sizes="304px"
              className="object-cover transition-transform duration-500 group-hover/promo:scale-[1.04]"
              style={{ objectPosition: promo.position }}
            />
            <div
              aria-hidden
              className="absolute inset-0 bg-gradient-to-t from-[hsl(210_35%_12%/0.92)] via-[hsl(210_35%_12%/0.5)] to-[hsl(210_35%_12%/0.1)]"
            />
            <div className="relative p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">{promo.eyebrow}</p>
              <p className="mt-1.5 font-heading text-[1.1rem] leading-snug tracking-tight text-white">{promo.title}</p>
              <p className="mt-1.5 text-xs leading-snug text-white/80">{promo.description}</p>
              <span className="mt-3.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-medium text-foreground shadow-sm transition-colors group-hover/promo:bg-primary-subtle">
                {promo.cta}
                <ArrowUpRight className="size-3.5" aria-hidden />
              </span>
            </div>
          </NavHref>
        </div>
      : null}
    </div>
  );
}
