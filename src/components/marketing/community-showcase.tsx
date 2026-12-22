"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Building2, HandHeart, MessagesSquare, ShieldCheck, UserPlus, Users, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

type Id = "prayer" | "members" | "groups" | "chat";

function Chip({ children, tone = "soft" }: { children: ReactNode; tone?: "soft" | "solid" | "green" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium",
        tone === "soft" && "bg-primary/10 text-primary",
        tone === "solid" && "bg-primary text-primary-foreground",
        tone === "green" && "bg-emerald-600/10 text-emerald-700"
      )}
    >
      {children}
    </span>
  );
}

const FEATURES: readonly {
  id: Id;
  title: string;
  body: string;
  icon: LucideIcon;
  tag: string;
  preview: ReactNode;
}[] = [
  {
    id: "prayer",
    title: "Prayer Requests",
    body: "Members share prayer requests, and authorized church team members moderate them.",
    icon: HandHeart,
    tag: "Moderated",
    preview: (
      <div className="rounded-md border border-border bg-card p-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-semibold text-foreground">Please pray for our youth retreat</p>
          <Chip tone="green">
            <ShieldCheck className="size-3" aria-hidden="true" /> Approved by your team
          </Chip>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
          Requests are reviewed by your team before they appear to the congregation.
        </p>
        <div className="mt-2">
          <Chip tone="solid">
            <HandHeart className="size-3" aria-hidden="true" /> Praying
          </Chip>
        </div>
      </div>
    ),
  },
  {
    id: "members",
    title: "Members",
    body: "Bring your congregation into one place, with roles for your church team.",
    icon: Users,
    tag: "Roles",
    preview: (
      <div className="rounded-md border border-border bg-card p-2.5 shadow-sm">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Church team roles</p>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {["Church admin", "Leader", "Editor", "Volunteer", "Member"].map((r) => (
            <Chip key={r}>{r}</Chip>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
          <UserPlus className="size-3.5 text-primary" aria-hidden="true" />
          Invite people by email and assign a role.
        </div>
      </div>
    ),
  },
  {
    id: "groups",
    title: "Groups & Ministries",
    body: "Organise small groups, teams and ministries.",
    icon: Building2,
    tag: "Groups",
    preview: (
      <div className="rounded-md border border-border bg-card p-2.5 shadow-sm">
        <ul className="divide-y divide-border/60">
          {["Youth ministry", "Home group", "Worship team"].map((g) => (
            <li key={g} className="flex items-center gap-2.5 py-1.5 first:pt-0 last:pb-0">
              <span className="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Building2 className="size-3.5" aria-hidden="true" />
              </span>
              <span className="text-[13px] font-medium text-foreground">{g}</span>
              <span className="ml-auto text-[10px] text-muted-foreground">Sample group</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-1.5 border-t border-border pt-2">
          {["Owner", "Admin", "Member"].map((r) => (
            <Chip key={r}>{r}</Chip>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: "chat",
    title: "Community Chat",
    body: "Church and group conversations in one place, available on paid plans.",
    icon: MessagesSquare,
    tag: "Paid plans",
    preview: (
      <div className="rounded-md border border-border bg-card p-2.5 shadow-sm">
        <div className="flex gap-1.5">
          <Chip tone="solid">Church chat</Chip>
          <Chip>Group chat</Chip>
        </div>
        <div className="mt-2 space-y-1.5" aria-hidden="true">
          <p className="max-w-[80%] rounded-xl rounded-bl-sm bg-foreground/[0.06] px-3 py-1.5 text-xs text-foreground">
            See you at the gathering this week.
          </p>
          <p className="ml-auto max-w-[70%] rounded-xl rounded-br-sm bg-primary px-3 py-1.5 text-xs text-primary-foreground">
            Looking forward to it.
          </p>
        </div>
        <p className="mt-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
          Community Chat is included on paid plans.
        </p>
      </div>
    ),
  },
];

export function CommunityShowcase() {
  const [active, setActive] = useState<Id>("prayer");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const i = FEATURES.findIndex((f) => f.id === active);
    let n = i;
    if (event.key === "ArrowDown") n = (i + 1) % FEATURES.length;
    else if (event.key === "ArrowUp") n = (i - 1 + FEATURES.length) % FEATURES.length;
    else return;
    event.preventDefault();
    const t = FEATURES[n]!;
    setActive(t.id);
    refs.current[t.id]?.focus();
  }

  return (
    <section
      id="community"
      aria-labelledby="community-title"
      className="scroll-mt-20 bg-white py-16 sm:py-20 lg:py-24"
    >
      <div className="container">
        <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-16">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-[hsl(30_55%_96%)] px-3.5 py-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-foreground/80">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
              Church Community
            </p>
            <h2
              id="community-title"
              className="mt-5 max-w-2xl font-heading text-[2.3rem] leading-[1.04] tracking-tight text-foreground sm:text-5xl lg:text-[3.4rem]"
            >
              Care for your church family <span className="block text-primary">between Sundays.</span>
            </h2>
          </div>
          <div className="lg:pb-2">
            <p className="max-w-md text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Bring your members, prayer requests, groups and conversations together in one welcoming church community.
            </p>
            <Link
              href="/features/church-community"
              className="group mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-[0_12px_24px_-12px_hsl(var(--primary)/0.8)] transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Discover Church Community
              <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="mt-12 rounded-[2rem] border border-[hsl(30_30%_88%)] bg-[hsl(32_50%_95%)] p-4 shadow-[0_40px_80px_-56px_hsl(var(--foreground)/0.4)] sm:p-6 lg:mt-14 lg:p-8">
          <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,0.42fr)_minmax(0,0.58fr)] lg:gap-10">
            {/* Photography */}
            <div className="relative mx-auto w-full max-w-md lg:mx-0 lg:max-w-none">
              <div className="rounded-[1.5rem] border border-primary/25 p-1.5">
                <div className="relative aspect-[4/3] max-h-[460px] w-full overflow-hidden rounded-[1.15rem]">
                  <Image
                    src="/templates/parish/defaults/sermon-1.webp"
                    alt="Church members holding hands in a circle of prayer"
                    fill
                    sizes="(min-width: 1024px) 40vw, 90vw"
                    className="object-cover object-[50%_40%]"
                  />
                  <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-foreground/30 via-transparent to-transparent" />
                  <ul className="absolute inset-x-3 bottom-3 flex flex-wrap justify-center gap-x-3 gap-y-0.5 rounded-full bg-card/95 px-3 py-1.5 text-[10px] font-medium text-foreground shadow-md backdrop-blur sm:text-xs">
                    {["Members", "Groups", "Prayer requests", "Chat"].map((t) => (
                      <li key={t} className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
                        {t}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Selector */}
            <div role="group" aria-label="Community features" onKeyDown={onKeyDown} className="space-y-1">
              {FEATURES.map((f, i) => {
                const open = f.id === active;
                const Icon = f.icon;
                return (
                  <div
                    key={f.id}
                    className={cn(
                      "relative overflow-hidden transition-all duration-300 motion-reduce:transition-none",
                      open
                        ? "rounded-lg border border-[hsl(30_30%_88%)] bg-card shadow-[0_18px_40px_-28px_hsl(var(--foreground)/0.35)]"
                        : "border-b border-[hsl(30_30%_88%)] last:border-b-0 hover:bg-card/50"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute inset-y-0 left-0 w-[3px] bg-primary transition-transform duration-300 motion-reduce:transition-none",
                        open ? "scale-y-100" : "scale-y-0"
                      )}
                    />
                    <h3>
                      <button
                        ref={(el) => {
                          refs.current[f.id] = el;
                        }}
                        type="button"
                        id={`community-btn-${f.id}`}
                        aria-expanded={open}
                        aria-controls={`community-panel-${f.id}`}
                        onClick={() => setActive(f.id)}
                        className="flex w-full items-start gap-3 px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6"
                      >
                        <span className="mt-0.5 w-5 shrink-0 text-xs tabular-nums text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                        <span className="mt-0.5 flex size-5 items-center justify-center text-primary">
                          <Icon className={cn("size-5 transition-opacity", open ? "opacity-100" : "opacity-60")} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          {open ? (
                            <span className="mb-0.5 block text-[9px] font-semibold uppercase tracking-[0.18em] text-primary">
                              Expanded &amp; active
                            </span>
                          ) : null}
                          <span className="flex items-center justify-between gap-3">
                            <span className={cn("font-heading text-base", open ? "text-foreground" : "text-foreground/75")}>{f.title}</span>
                            <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">{f.tag}</span>
                          </span>
                          <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{f.body}</span>
                        </span>
                      </button>
                    </h3>
                    <div
                      id={`community-panel-${f.id}`}
                      role="region"
                      aria-labelledby={`community-btn-${f.id}`}
                      className={cn(
                        "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
                        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                      )}
                    >
                      <div className="overflow-hidden" inert={!open}>
                        <div className="px-4 pb-3 pl-[3.5rem]">
                          {f.preview}
                          <p className="mt-1 text-[9px] text-muted-foreground">Sample content for illustration.</p>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}


