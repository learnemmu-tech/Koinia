"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Globe,
  HandHeart,
  Landmark,
  LayoutDashboard,
  MessagesSquare,
  Mic2,
  Play,
  Users,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

type TabId = "website" | "ministry" | "community" | "activities" | "giving";

const TABS: readonly {
  id: TabId;
  label: string;
  icon: LucideIcon;
  caption: string;
  cta: string;
  href: string;
}[] = [
  {
    id: "website",
    label: "Church Website",
    icon: Globe,
    caption: "Choose a template, publish your pages and keep your church website in one place.",
    cta: "Explore websites",
    href: "/features/church-websites",
  },
  {
    id: "ministry",
    label: "Ministry Content",
    icon: Mic2,
    caption: "Sermons, worship songs, articles and video links, published once and shown on your website.",
    cta: "Explore ministry content",
    href: "/features/ministry-media",
  },
  {
    id: "community",
    label: "Community",
    icon: Users,
    caption: "Members, groups, prayer requests and chat for your congregation.",
    cta: "Explore community",
    href: "/features/church-community",
  },
  {
    id: "activities",
    label: "Activities",
    icon: CalendarDays,
    caption: "Publish church events with details and registration where your church enables it.",
    cta: "Explore events",
    href: "/features/events",
  },
  {
    id: "giving",
    label: "Giving",
    icon: HandHeart,
    caption: "Giving campaigns paid directly to your church by UPI or bank transfer. Card payments are not available.",
    cta: "Explore giving",
    href: "/features/online-giving",
  },
];

/* ------------------------------------------------------------ Dashboard */

const SIDEBAR: readonly { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: "website", label: "Website", icon: Globe },
  { id: "ministry", label: "Ministry content", icon: Mic2 },
  { id: "community", label: "Community", icon: Users },
  { id: "activities", label: "Activities", icon: CalendarDays },
  { id: "giving", label: "Giving", icon: HandHeart },
];

function Dashboard({ active }: { active: TabId }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-card shadow-[0_50px_90px_-45px_hsl(var(--foreground)/0.55)] transition-shadow duration-500 lg:h-full",
        active === "website" ? "border-primary/40 ring-4 ring-primary/10" : "border-foreground/10"
      )}
    >
      <div className="flex items-center gap-3 border-b border-border bg-[hsl(30_25%_95%)] px-4 py-2.5">
        <span aria-hidden="true" className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-[#e8806b]" />
          <span className="size-2.5 rounded-full bg-[#e6bb5c]" />
          <span className="size-2.5 rounded-full bg-[#7cbf7a]" />
        </span>
        <div className="mx-auto flex h-6 w-full max-w-xs items-center justify-center gap-1.5 rounded-md bg-card px-3 text-[11px] text-muted-foreground">
          <LayoutDashboard className="size-3" aria-hidden="true" /> FaithSouls dashboard
        </div>
        <span className="hidden w-12 sm:block" aria-hidden="true" />
      </div>

      <div className="grid lg:h-[calc(100%-2.6rem)] sm:grid-cols-[9.5rem_minmax(0,1fr)]">
        <nav aria-hidden="true" className="hidden border-r border-border bg-[hsl(30_25%_97%)] p-3 sm:block">
          <p className="px-2 pb-2 pt-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Workspace</p>
          <ul className="space-y-1">
            {SIDEBAR.map(({ id, label, icon: Icon }) => (
              <li
                key={id}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors duration-300",
                  active === id ? "bg-primary text-primary-foreground" : "text-foreground/65"
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-heading text-lg leading-none text-foreground">Church website</p>
              <p className="mt-1 text-[11px] text-muted-foreground">Sample church · template preview</p>
            </div>
            <span className="rounded-full bg-emerald-600/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700">Published</span>
          </div>

          <div className="mt-4 overflow-hidden rounded-lg border border-border">
            <div className="flex items-center justify-between border-b border-border bg-card px-3 py-1.5 text-[10px]">
              <span className="font-heading text-[11px] text-foreground">Sample Church</span>
              <span className="hidden gap-3 text-muted-foreground sm:flex">
                <span>Home</span>
                <span>Sermons</span>
                <span>Events</span>
                <span>Give</span>
              </span>
            </div>
            <div className="relative aspect-[16/8] lg:aspect-auto lg:h-[11.5rem]">
              <Image
                src="/templates/heritage/hero-fallback.jpg"
                alt="Church website template preview"
                fill
                sizes="(min-width: 1024px) 40vw, 90vw"
                className="object-cover"
                priority={false}
              />
              <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-foreground/75 via-foreground/35 to-transparent" />
              <div className="absolute inset-y-0 left-0 flex max-w-[60%] flex-col justify-center p-4 text-background sm:p-6">
                <p className="font-heading text-xl leading-tight sm:text-2xl">Sunday Worship</p>
                <p className="mt-1 text-[11px] text-background/80">Join us this week.</p>
                <span className="mt-3 inline-flex w-fit rounded bg-primary px-2.5 py-1 text-[10px] font-semibold text-primary-foreground">
                  Plan your visit
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 text-[11px]">
            <span className="text-muted-foreground">Template</span>
            {["Signature", "Heritage", "Parish"].map((name) => (
              <span
                key={name}
                className={cn(
                  "rounded-md border px-2 py-0.5 font-medium",
                  name === "Heritage" ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground"
                )}
              >
                {name}
              </span>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              ["Sermons", "/templates/heritage/featured-sermon.jpg"],
              ["Events", "/templates/heritage/event-fallback.svg"],
              ["Giving", "/templates/heritage/giving-fallback.jpg"],
            ].map(([label, src]) => (
              <div key={label} className="relative h-14 overflow-hidden rounded-md bg-muted lg:h-[4.2rem]">
                <Image src={src!} alt="" fill sizes="160px" className="object-cover" />
                <div aria-hidden="true" className="absolute inset-0 bg-foreground/35" />
                <span className="absolute bottom-1.5 left-2 text-[10px] font-semibold text-background">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Feature previews */

function PreviewShell({
  id,
  active,
  title,
  icon: Icon,
  children,
}: {
  id: TabId;
  active: TabId;
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  const on = active === id;
  return (
    <div
      className={cn(
        "rounded-xl border bg-card p-3.5 transition-all duration-500 motion-reduce:transition-none",
        on
          ? "border-primary/50 shadow-[0_24px_50px_-26px_hsl(var(--primary)/0.65)] ring-4 ring-primary/10 lg:scale-[1.03]"
          : "border-foreground/10 shadow-[0_18px_36px_-28px_hsl(var(--foreground)/0.5)] lg:opacity-80"
      )}
    >
      <div className="mb-3 flex items-center gap-2">
        <span className={cn("flex size-6 items-center justify-center rounded-md", on ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
          <Icon className="size-3.5" aria-hidden="true" />
        </span>
        <p className="text-xs font-semibold text-foreground">{title}</p>
      </div>
      {children}
    </div>
  );
}

const WAVE = [4, 8, 13, 7, 16, 10, 19, 9, 14, 21, 11, 7, 17, 12, 6, 15];

function MinistryPreview({ active }: { active: TabId }) {
  return (
    <PreviewShell id="ministry" active={active} title="Ministry content" icon={Mic2}>
      <div className="flex items-center gap-2.5 rounded-lg bg-[hsl(30_25%_96%)] p-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Play className="size-3 translate-x-px fill-current" aria-hidden="true" />
        </span>
        <div aria-hidden="true" className="flex h-6 flex-1 items-center gap-[2px]">
          {WAVE.map((h, i) => (
            <span key={i} className={cn("w-[2.5px] rounded-full", i < 7 ? "bg-primary" : "bg-foreground/20")} style={{ height: h }} />
          ))}
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-2.5">
        <div className="relative size-9 shrink-0 overflow-hidden rounded-md bg-muted">
          <Image src="/templates/heritage/songs-worship.jpg" alt="" fill sizes="40px" className="object-cover" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">Amazing Grace</p>
          <p className="truncate text-[10px] text-muted-foreground">Worship song · Lyrics</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1">
        {["Sermons", "Songs", "Articles", "Video links"].map((c) => (
          <span key={c} className="rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-medium text-primary">
            {c}
          </span>
        ))}
      </div>
    </PreviewShell>
  );
}

function CommunityPreview({ active }: { active: TabId }) {
  return (
    <PreviewShell id="community" active={active} title="Community" icon={Users}>
      <div className="flex items-center justify-between">
        <div aria-hidden="true" className="flex -space-x-1.5">
          {["A", "R", "D", "M"].map((l, i) => (
            <span
              key={l}
              className={cn(
                "flex size-6 items-center justify-center rounded-full border-2 border-card text-[9px] font-semibold",
                ["bg-primary/20 text-primary", "bg-foreground/10 text-foreground", "bg-amber-500/20 text-amber-700", "bg-emerald-600/15 text-emerald-700"][i]
              )}
            >
              {l}
            </span>
          ))}
        </div>
        <span className="text-[10px] text-muted-foreground">Members &amp; groups</span>
      </div>
      <div className="mt-3 rounded-lg border border-border p-2">
        <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-primary">Prayer request</p>
        <p className="mt-0.5 text-[11px] leading-snug text-foreground">Please pray for our youth retreat this weekend.</p>
      </div>
      <div className="mt-2 space-y-1.5" aria-hidden="true">
        <p className="max-w-[80%] rounded-lg rounded-bl-sm bg-foreground/[0.06] px-2 py-1 text-[10px] text-foreground">Praying for you all.</p>
        <p className="ml-auto max-w-[70%] rounded-lg rounded-br-sm bg-primary px-2 py-1 text-[10px] text-primary-foreground">Thank you!</p>
      </div>
    </PreviewShell>
  );
}

function ActivitiesPreview({ active }: { active: TabId }) {
  const events = [
    { day: "21", mon: "DEC", title: "Sunday Worship", meta: "Event details" },
    { day: "26", mon: "DEC", title: "Youth Night", meta: "Registration open" },
  ];
  return (
    <PreviewShell id="activities" active={active} title="Activities & events" icon={CalendarDays}>
      <ul className="space-y-2">
        {events.map((e) => (
          <li key={e.title} className="flex items-center gap-2.5 rounded-lg border border-border p-2">
            <span className="flex w-9 shrink-0 flex-col items-center rounded-md bg-primary/10 py-1 text-primary">
              <span className="text-sm font-semibold leading-none">{e.day}</span>
              <span className="text-[8px] font-semibold tracking-wider">{e.mon}</span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-foreground">{e.title}</p>
              <p className="truncate text-[10px] text-muted-foreground">{e.meta}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 rounded-md bg-primary px-2 py-1.5 text-center text-[10px] font-semibold text-primary-foreground">Register</p>
    </PreviewShell>
  );
}

function QrGlyph() {
  const cells = [
    "1110110111", "1010101001", "1110011101", "0001110010", "1101001111",
    "0110110100", "1011001011", "0100111010", "1111010110", "1001101101",
  ];
  return (
    <svg viewBox="0 0 10 10" className="size-14 shrink-0 text-foreground" role="img" aria-label="Sample UPI QR code" shapeRendering="crispEdges">
      {cells.map((row, y) =>
        [...row].map((c, x) => (c === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null))
      )}
    </svg>
  );
}

function GivingPreview({ active }: { active: TabId }) {
  return (
    <PreviewShell id="giving" active={active} title="Giving campaign" icon={Landmark}>
      <p className="text-xs font-semibold text-foreground">Building Fund</p>
      <div className="mt-2 flex items-center gap-3">
        <div className="rounded-md border border-border bg-card p-1.5">
          <QrGlyph />
        </div>
        <dl className="min-w-0 space-y-1.5 text-[10px]">
          <div>
            <dt className="text-muted-foreground">UPI ID</dt>
            <dd className="truncate font-medium text-foreground">church@upi</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Also accepts</dt>
            <dd className="font-medium text-foreground">Bank transfer</dd>
          </div>
        </dl>
      </div>
      <p className="mt-2.5 border-t border-border pt-2 text-[10px] text-muted-foreground">Paid directly to the church.</p>
    </PreviewShell>
  );
}

/* ------------------------------------------------------------ Connector */

/** Elbow connector drawn in the gap between a side column and the dashboard. */
function Spine({ side, active, ids }: { side: "left" | "right"; active: TabId; ids: [TabId, TabId] }) {
  const lit = ids.includes(active);
  const pos = side === "left" ? "-right-10" : "-left-10";
  const tone = lit ? "bg-primary" : "bg-primary/30";
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 hidden w-10 lg:block", pos)}>
      <span className={cn("absolute inset-x-1/2 top-[25%] bottom-[25%] w-px -translate-x-1/2 transition-colors duration-500", tone)} />
      {[25, 50, 75].map((top) => (
        <span key={top} className={cn("absolute inset-x-0 h-px transition-colors duration-500", tone)} style={{ top: `${top}%` }} />
      ))}
      {[25, 75].map((top) => (
        <span key={top} className="absolute left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ top: `${top}%` }} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ Section */

export function PlatformShowcase() {
  const [active, setActive] = useState<TabId>("website");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tab = TABS.find((t) => t.id === active) ?? TABS[0]!;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = TABS.findIndex((t) => t.id === active);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    else return;
    event.preventDefault();
    const target = TABS[next]!;
    setActive(target.id);
    refs.current[target.id]?.focus();
  }

  return (
    <section
      id="platform"
      aria-labelledby="platform-title"
      className="relative scroll-mt-20 overflow-hidden bg-gradient-to-b from-[hsl(40_45%_97%)] via-[hsl(36_50%_94%)] to-[hsl(24_55%_92%)] py-20 sm:py-24 lg:py-28"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.5] [background-image:linear-gradient(hsl(var(--primary)/0.08)_1px,transparent_1px),linear-gradient(90deg,hsl(var(--primary)/0.08)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(70%_60%_at_50%_62%,black,transparent_75%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_40%_at_50%_58%,hsl(var(--primary)/0.10),transparent_70%)]"
      />

      <div className="container relative">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.28em] text-primary">The FaithSouls Platform</p>
          <h2
            id="platform-title"
            className="mt-5 text-balance font-heading text-[2.4rem] leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-[3.6rem]"
          >
            One platform. <span className="text-primary">Every part of church life.</span>
          </h2>
          <p className="mx-auto mt-6 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
            Everything your church needs to manage its digital presence, share ministry, bring people together,
            organise activities, and receive giving — connected through one unified workspace.
          </p>
        </div>

        <div className="mt-10 flex justify-center">
          <div
            role="tablist"
            aria-label="Platform features"
            onKeyDown={onKeyDown}
            className="-mx-4 flex max-w-full gap-1 overflow-x-auto rounded-lg border border-foreground/10 bg-card/70 p-1 shadow-sm backdrop-blur-sm sm:mx-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {TABS.map((item) => {
              const selected = item.id === active;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    refs.current[item.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`platform-tab-${item.id}`}
                  aria-selected={selected}
                  aria-controls="platform-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActive(item.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-[0.8rem] font-medium transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none sm:px-4 sm:text-sm",
                    selected ? "bg-primary text-primary-foreground shadow-sm" : "text-foreground/65 hover:bg-foreground/[0.05] hover:text-foreground"
                  )}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="tabpanel"
          id="platform-panel"
          aria-labelledby={`platform-tab-${tab.id}`}
          className="mt-10 lg:mt-14"
        >
          <div className="grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)_15rem] lg:items-center lg:gap-10 xl:grid-cols-[16rem_minmax(0,1fr)_16rem]">
            <div className="order-2 grid gap-4 sm:grid-cols-2 lg:order-1 lg:relative lg:flex lg:flex-col lg:gap-8">
              <MinistryPreview active={active} />
              <CommunityPreview active={active} />
              <Spine side="left" active={active} ids={["ministry", "community"]} />
            </div>

            <div className="order-1 lg:order-2 lg:h-[35rem]">
              <Dashboard active={active} />
            </div>

            <div className="order-3 grid gap-4 sm:grid-cols-2 lg:relative lg:flex lg:flex-col lg:gap-8">
              <ActivitiesPreview active={active} />
              <GivingPreview active={active} />
              <Spine side="right" active={active} ids={["activities", "giving"]} />
            </div>
          </div>

          <div className="mx-auto mt-10 flex max-w-xl flex-col items-center gap-3 text-center">
            <p key={tab.id} className="platform-panel-in text-pretty text-[0.95rem] leading-relaxed text-foreground/80">
              {tab.caption}
            </p>
            <Link
              href={tab.href}
              className="group inline-flex items-center gap-2 border-b-2 border-primary pb-1 text-sm font-semibold text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
            >
              {tab.cta}
              <ArrowRight className="size-4 text-primary transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
            </Link>
            <p className="text-xs text-muted-foreground">
              Sample content shown in a recreation of the FaithSouls dashboard. Photography comes from the template image library.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

