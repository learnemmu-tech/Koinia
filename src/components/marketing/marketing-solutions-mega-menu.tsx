"use client";

import Image from "next/image";
import { ArrowRight, ArrowUpRight, BookOpen, ClipboardList, Users, type LucideIcon } from "lucide-react";

import { NavHref } from "@/components/marketing/marketing-nav-href";
import type { MarketingNavLink } from "@/config/marketing";

const ICONS: Record<string, LucideIcon> = {
  "/features#for-pastors": BookOpen,
  "/features#for-administrators": ClipboardList,
  "/features#for-ministry-leaders": Users,
};

/**
 * Display copy for the Solutions cards. Destinations stay on MARKETING_NAV.
 * Administrators keep giving (not a generic "operations" claim).
 */
const CARD_COPY: Record<string, string> = {
  "/features#for-pastors": "Share teaching, sermons and care for your people.",
  "/features#for-administrators": "Manage members, events and giving.",
  "/features#for-ministry-leaders": "Lead groups, worship and ministry activities.",
};

const PROMO = {
  image: "/templates/heritage/featured-sermon.jpg",
  imageAlt: "Church ministry gathering",
  href: "/features",
} as const;

export function MarketingSolutionsMegaMenu({ items }: { items: MarketingNavLink[] }) {
  return (
    <div className="flex w-[min(62rem,calc(100vw-3rem))] max-h-[calc(100dvh-5.5rem)] flex-col overflow-x-hidden bg-card lg:flex-row">
      <nav aria-label="Solutions" className="min-w-0 flex-[1.85] p-4 sm:p-5">
        <p className="px-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">By role</p>
        <ul className="mt-3 grid auto-rows-fr gap-3 sm:grid-cols-3">
          {items.map((item) => {
            const Icon = ICONS[item.href];
            return (
              <li key={item.href} className="min-w-0">
                <NavHref
                  href={item.href}
                  className="group flex h-full flex-col rounded-xl border border-border/80 bg-background p-4 transition-colors hover:border-primary/30 hover:bg-primary-subtle/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary-subtle text-primary">
                    {Icon ? <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden /> : null}
                  </span>
                  <span className="mt-3 flex items-start justify-between gap-2">
                    <span className="text-[13.5px] font-semibold leading-5 text-foreground">{item.label}</span>
                    <ArrowRight
                      className="mt-0.5 size-3.5 shrink-0 text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                      aria-hidden
                    />
                  </span>
                  <span className="mt-1.5 text-xs leading-snug text-muted-foreground">
                    {CARD_COPY[item.href] ?? item.description}
                  </span>
                </NavHref>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="w-full shrink-0 p-3 pt-0 lg:w-[min(20.5rem,34%)] lg:p-3 lg:pl-0">
        <NavHref
          href={PROMO.href}
          className="group/promo relative flex min-h-[12.5rem] flex-col justify-end overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card lg:h-full"
        >
          <Image
            src={PROMO.image}
            alt={PROMO.imageAlt}
            fill
            sizes="328px"
            className="object-cover object-[50%_40%] transition-transform duration-500 group-hover/promo:scale-[1.04]"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-t from-[hsl(210_35%_12%/0.92)] via-[hsl(210_35%_12%/0.5)] to-[hsl(210_35%_12%/0.08)]"
          />
          <div className="relative p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">Featured</p>
            <p className="mt-1.5 font-heading text-[1.1rem] leading-snug tracking-tight text-white">
              Equip your ministry. Connect your church.
            </p>
            <p className="mt-1.5 text-xs leading-snug text-white/80">Bring your church&apos;s ministry activities together.</p>
            <span className="mt-3.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-medium text-foreground shadow-sm transition-colors group-hover/promo:bg-primary-subtle">
              Explore the platform
              <ArrowUpRight className="size-3.5" aria-hidden />
            </span>
          </div>
        </NavHref>
      </div>
    </div>
  );
}
