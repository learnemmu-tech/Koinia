"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Globe, HandHeart, Mic2, Users, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const HOLD_MS = 4000;
const EXIT_MS = 650;

type Feature = {
  key: string;
  title: string;
  description: string;
  pill: string;
  icon: LucideIcon;
};

const FEATURES: readonly Feature[] = [
  {
    key: "website",
    title: "Church Websites",
    description: "Beautiful, customizable websites for churches.",
    pill: "Signature · Heritage · Parish templates",
    icon: Globe,
  },
  {
    key: "ministry",
    title: "Ministry Content",
    description: "Manage and share sermons, worship songs, articles and videos.",
    pill: "Sermons · Songs · Articles · Video links",
    icon: Mic2,
  },
  {
    key: "community",
    title: "Church Community",
    description: "Bring members together through groups, communication and prayer requests.",
    pill: "Groups · Chat · Prayer requests",
    icon: Users,
  },
  {
    key: "events",
    title: "Events & Registration",
    description: "Organize church events, gatherings and registrations.",
    pill: "Event details · Registration on Pro",
    icon: CalendarDays,
  },
  {
    key: "giving",
    title: "Online Giving",
    description: "Make church giving accessible through supported giving methods.",
    pill: "UPI · Bank transfer, direct to your church",
    icon: HandHeart,
  },
];

const pad = (n: number) => String(n + 1).padStart(2, "0");

/** Fills over HOLD_MS. Remounts (via key) whenever the cycle restarts. */
function Fill({ axis, running }: { axis: "x" | "y"; running: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!running) return;
    const id = window.requestAnimationFrame(() => window.requestAnimationFrame(() => setOn(true)));
    return () => window.cancelAnimationFrame(id);
  }, [running]);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute bg-primary ease-linear",
        axis === "y" ? "inset-x-0 top-0" : "inset-y-0 left-0",
        axis === "y" ? (on || !running ? "h-full" : "h-0") : on || !running ? "w-full" : "w-0"
      )}
      style={{ transitionProperty: axis === "y" ? "height" : "width", transitionDuration: on ? `${HOLD_MS}ms` : "0ms" }}
    />
  );
}

export function HeroFeatureShowcase() {
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<"enter" | "exit">("enter");
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    const vis = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", vis);
    return () => {
      media.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  const running = !paused && !hidden && !reduceMotion;

  useEffect(() => {
    if (!running) {
      setPhase("enter");
      return;
    }
    let exitTimer: number | undefined;
    const holdTimer = window.setTimeout(() => {
      setPhase("exit");
      exitTimer = window.setTimeout(() => {
        setIndex((i) => (i + 1) % FEATURES.length);
        setPhase("enter");
      }, EXIT_MS);
    }, HOLD_MS);
    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(exitTimer);
    };
  }, [index, running, cycle]);

  function go(i: number) {
    setIndex(i);
    setPhase("enter");
    setCycle((c) => c + 1);
  }

  const feature = FEATURES[index]!;
  const Icon = feature.icon;
  const prev = FEATURES[(index - 1 + FEATURES.length) % FEATURES.length]!;
  const next = FEATURES[(index + 1) % FEATURES.length]!;
  const anim = reduceMotion ? "" : phase === "exit" ? "hero-feature-exit" : "hero-feature-enter";
  const delay = (ms: number) => (phase === "enter" && !reduceMotion ? { animationDelay: `${ms}ms` } : undefined);

  return (
    <div
      className="relative flex h-full min-h-[32rem] flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[hsl(30_55%_96%)] via-[hsl(22_62%_93%)] to-[hsl(18_58%_90%)] px-6 py-16 sm:min-h-[36rem] lg:min-h-[40rem]"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {/* Restrained grid + warm glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 [background-image:linear-gradient(hsl(var(--primary)/0.09)_1px,transparent_1px),linear-gradient(90deg,hsl(var(--primary)/0.09)_1px,transparent_1px)] [background-size:64px_64px] [mask-image:radial-gradient(75%_75%_at_50%_50%,black,transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(45%_40%_at_50%_48%,hsl(var(--primary)/0.14),transparent_70%)]"
      />

      {/* Faint previous / next */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => go((index - 1 + FEATURES.length) % FEATURES.length)}
        className="absolute inset-x-8 top-6 hidden rounded-2xl border border-white/60 bg-white/40 px-5 py-3 text-left opacity-60 shadow-sm backdrop-blur-[2px] sm:block lg:inset-x-16"
      >
        <span className="text-sm font-semibold text-primary/60">{pad((index - 1 + FEATURES.length) % FEATURES.length)}</span>
        <span className="ml-2 text-sm font-medium text-foreground/45">{prev.title}</span>
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => go((index + 1) % FEATURES.length)}
        className="absolute inset-x-8 bottom-6 hidden rounded-2xl border border-white/60 bg-white/40 px-5 py-3 text-left opacity-60 shadow-sm backdrop-blur-[2px] sm:block lg:inset-x-16"
      >
        <span className="text-sm font-semibold text-primary/60">{pad((index + 1) % FEATURES.length)}</span>
        <span className="ml-2 text-sm font-medium text-foreground/45">{next.title}</span>
      </button>

      {/* Active feature */}
      <div
        key={`${feature.key}-${cycle}`}
        aria-live="polite"
        className="relative flex max-w-md flex-col items-center text-center lg:mr-10"
      >
        <p className={cn("text-[0.7rem] font-semibold uppercase tracking-[0.22em] text-primary", anim)} style={delay(0)}>
          {pad(index)} / {pad(FEATURES.length - 1)} <span className="text-primary/50">· Feature</span>
        </p>
        <div
          className={cn(
            "mt-6 flex size-[7.5rem] items-center justify-center rounded-[1.9rem] border border-white bg-card shadow-[0_32px_60px_-26px_hsl(var(--primary)/0.55)] sm:size-[8.5rem]",
            anim
          )}
          style={delay(70)}
        >
          <Icon className="size-[3.6rem] stroke-[1.4] text-primary sm:size-16" aria-hidden="true" />
        </div>
        <h2
          className={cn("mt-8 font-heading text-3xl tracking-tight text-foreground sm:text-4xl", anim)}
          style={delay(140)}
        >
          {feature.title}
        </h2>
        <p
          className={cn("mt-3 max-w-[22rem] text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg", anim)}
          style={delay(210)}
        >
          {feature.description}
        </p>
        <p
          className={cn(
            "mt-6 inline-flex items-center gap-2 rounded-full border border-white bg-card/90 px-4 py-2 text-xs font-medium text-foreground shadow-sm sm:text-sm",
            anim
          )}
          style={delay(290)}
        >
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />
          {feature.pill}
        </p>
      </div>

      {/* Desktop rail */}
      <ol
        aria-label="Platform features"
        className="absolute right-6 top-1/2 hidden -translate-y-1/2 flex-col gap-5 lg:flex xl:right-10"
      >
        {FEATURES.map((f, i) => {
          const selected = i === index;
          return (
            <li key={f.key} className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => go(i)}
                aria-label={`${f.title}, feature ${i + 1} of ${FEATURES.length}`}
                aria-current={selected ? "true" : undefined}
                className={cn(
                  "text-sm font-semibold tabular-nums transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected ? "text-primary" : "text-foreground/40 hover:text-foreground/70"
                )}
              >
                {pad(i)}
              </button>
              <span className="relative h-9 w-[3px] overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
                {selected ? <Fill key={`${index}-${cycle}-${running}`} axis="y" running={running} /> : null}
              </span>
            </li>
          );
        })}
      </ol>

      {/* Mobile / tablet progress */}
      <ol aria-label="Platform features" className="absolute inset-x-6 bottom-6 flex gap-2 sm:bottom-8 lg:hidden">
        {FEATURES.map((f, i) => (
          <li key={f.key} className="flex-1">
            <button
              type="button"
              onClick={() => go(i)}
              aria-label={`${f.title}, feature ${i + 1} of ${FEATURES.length}`}
              aria-current={i === index ? "true" : undefined}
              className="relative block h-6 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full bg-foreground/10">
                {i === index ? <Fill key={`${index}-${cycle}-${running}`} axis="x" running={running} /> : null}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

