import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Globe,
  Landmark,
  PlayCircle,
  QrCode,
  Receipt,
  ShieldCheck,
  Smartphone,
} from "lucide-react";

import { HeroFeatureShowcase } from "@/components/marketing/hero-feature-showcase";
import { CommunityShowcase } from "@/components/marketing/community-showcase";
import { MinistryShowcase } from "@/components/marketing/ministry-showcase";
import { MarketingSection, ProBadge, SectionHeading } from "@/components/marketing/marketing-section";
import { Button } from "@/components/ui/button";
import { MARKETING_SIGN_IN_URL, MARKETING_START_TRIAL_URL } from "@/config/marketing";
import { TRIAL_DURATION_DAYS } from "@/lib/subscription/trial";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ Hero */

export function HomeHero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden bg-white">
      <div className="grid lg:min-h-[40rem] lg:grid-cols-2">
        <div className="relative flex items-center bg-white px-6 py-14 sm:px-10 sm:py-20 lg:py-24 lg:pl-16 lg:pr-12 xl:pl-[max(4rem,calc((100vw-80rem)/2+2rem))]">
          <div className="max-w-xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/[0.06] px-3.5 py-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.16em] text-primary sm:text-xs">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
              All-in-one church platform
            </p>
            <h1
              id="hero-title"
              className="mt-7 font-heading text-[2.5rem] leading-[1.06] tracking-tight text-foreground sm:text-5xl lg:text-[3.4rem] xl:text-[3.7rem]"
            >
              Everything Your Church Needs to
              <span className="mt-1 block text-primary">Grow Together.</span>
            </h1>
            <p className="mt-6 max-w-md text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Bring your church website, ministry, community, events and giving together in one
              connected platform.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button asChild size="lg" className="w-full rounded-full px-7 sm:w-auto">
                <a href={MARKETING_START_TRIAL_URL}>
                  Start Free Trial
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
              </Button>
              <Button asChild size="lg" variant="outline" className="w-full rounded-full bg-white px-7 sm:w-auto">
                <Link href="/#how-it-works">
                  <PlayCircle className="size-4" aria-hidden="true" />
                  See How It Works
                </Link>
              </Button>
            </div>
          </div>
        </div>

        <div className="relative border-t border-border lg:border-l lg:border-t-0">
          <HeroFeatureShowcase />
        </div>
      </div>
    </section>
  );
}

/* --------------------------------------------------------- Platform pillars */

const PILLARS = [
  {
    title: "Church website",
    body: "A public website built from a template you choose and the content you publish.",
    items: ["Signature, Heritage, Parish", "Sermons, events, and ministry pages"],
    href: "/features/church-websites",
  },
  {
    title: "Ministry content",
    body: "One organised library for what your church teaches and sings.",
    items: ["Songs and sermons", "Articles, videos, Shorts, and books"],
    href: "/features/ministry-media",
  },
  {
    title: "Community",
    body: "Know your people and keep them connected between Sundays.",
    items: ["Members and groups", "Prayer requests and chat"],
    href: "/features/church-community",
  },
  {
    title: "Activities",
    body: "Publish services and gatherings so people know what's on.",
    items: ["Upcoming and past events", "Registration on Pro"],
    href: "/features/events",
  },
  {
    title: "Giving",
    body: "Gifts go straight to your church by UPI or bank transfer.",
    items: ["UPI QR and UPI ID", "Bank transfer"],
    href: "/features/online-giving",
  },
];

export function HomePillars() {
  return (
    <MarketingSection id="platform" tone="white" labelledBy="platform-title">
      <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SectionHeading
            id="platform-title"
            number="01"
            eyebrow="The platform"
            title="Five parts of church life, one dashboard"
            description="Most churches juggle a website builder, spreadsheets, and group chats. FaithSouls brings the work together, so what you publish once reaches your website and your members."
          />
        </div>
        <ol className="border-t border-border">
          {PILLARS.map((pillar, index) => (
            <li key={pillar.title} className="group border-b border-border">
              <Link
                href={pillar.href}
                className="grid gap-x-6 gap-y-3 py-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[4rem_1fr_auto] sm:items-start"
              >
                <span aria-hidden="true" className="font-heading text-3xl text-primary/70 transition-colors group-hover:text-primary">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="space-y-2">
                  <span className="block font-heading text-2xl text-foreground">{pillar.title}</span>
                  <span className="block text-muted-foreground">{pillar.body}</span>
                  <span className="flex flex-wrap gap-2 pt-1">
                    {pillar.items.map((item) => (
                      <span key={item} className="rounded-full bg-background px-3 py-1 text-xs font-medium text-foreground/80">
                        {item}
                      </span>
                    ))}
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="hidden size-5 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary sm:mt-2 sm:block"
                />
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </MarketingSection>
  );
}

/** Default imagery that ships with each template. Signature has none, so it shows a style sample. */
const TEMPLATE_IMAGERY: Partial<Record<string, string>> = {
  heritage: "/templates/heritage/worship-fallback.jpg",
  parish: "/templates/parish/hero.jpg",
};

export function TemplateArt({ id, name, className }: { id: string; name: string; className?: string }) {
  const src = TEMPLATE_IMAGERY[id];
  return (
    <div className={cn("relative aspect-[4/3] overflow-hidden rounded-[10px]", className)}>
      {src ? (
        <>
          <Image
            src={src}
            alt={`Default photography from the ${name} template`}
            fill
            sizes="(min-width: 768px) 30vw, 100vw"
            className="object-cover"
          />
        </>
      ) : (
        <div aria-hidden="true" className="flex h-full flex-col justify-between bg-primary p-6 text-primary-foreground">
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-foreground/80">Style sample</span>
          <span className="font-heading text-4xl leading-none sm:text-5xl">{name}</span>
          <span className="flex gap-2">
            <span className="h-2 w-10 rounded-full bg-background" />
            <span className="h-2 w-6 rounded-full bg-foreground" />
            <span className="h-2 w-4 rounded-full bg-primary-foreground/60" />
          </span>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------- Ministry & Media */

export function HomeContentBento() {
  return <MinistryShowcase />;
}

/* -------------------------------------------------------------- Community */

export function HomeCommunity() {
  return <CommunityShowcase />;
}

/* ----------------------------------------------------------------- Events */

export function HomeEvents() {
  return (
    <MarketingSection id="events" labelledBy="events-title">
      <div className="grid gap-12 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-20">
        <SectionHeading
          id="events-title"
          number="05"
          eyebrow="Events and registration"
          title="Publish what's on. Know who's coming."
          description="Share services, gatherings, and special events on your church website. On the Pro plan, signed-in members can register and receive an email confirmation."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-[10px] border border-border bg-card p-7">
            <CalendarDays className="size-6 text-primary" aria-hidden="true" />
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Every plan</p>
            <h3 className="mt-2 font-heading text-xl text-foreground">Event publishing</h3>
            <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
              <CheckItem>Upcoming and past events</CheckItem>
              <CheckItem>Event pages on your website</CheckItem>
              <CheckItem>Within your plan&apos;s limits</CheckItem>
            </ul>
          </div>
          <div className="rounded-[10px] border border-primary/40 bg-primary-subtle p-7 sm:translate-y-8">
            <div className="flex items-center justify-between gap-2">
              <Receipt className="size-6 text-primary" aria-hidden="true" />
              <ProBadge />
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-primary">Pro plan</p>
            <h3 className="mt-2 font-heading text-xl text-foreground">Event registration</h3>
            <ul className="mt-4 space-y-2 text-sm text-foreground/80">
              <CheckItem>Members register with their email</CheckItem>
              <CheckItem>Email confirmation for each registration</CheckItem>
            </ul>
          </div>
        </div>
      </div>
      <div className="mt-16 sm:mt-14">
        <ExploreLink href="/features/events">Explore Events</ExploreLink>
      </div>
    </MarketingSection>
  );
}

function ExploreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-2 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
    >
      <span className="border-b-2 border-primary/40 pb-0.5 transition-colors group-hover:border-primary">{children}</span>
      <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
    </Link>
  );
}

function CheckItem({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
      <span>{children}</span>
    </li>
  );
}

/* ----------------------------------------------------------------- Giving */

const GIVING_STEPS = [
  { icon: Smartphone, title: "Donor opens your giving page", body: "Your campaigns appear on your church website." },
  { icon: QrCode, title: "Pays your church directly", body: "By UPI QR code, UPI ID, or bank transfer." },
  { icon: Receipt, title: "Shares the payment reference", body: "The donor submits the reference from their payment." },
  { icon: ShieldCheck, title: "Your team confirms the gift", body: "Match the reference and mark the gift as received." },
];

export function HomeGiving() {
  return (
    <MarketingSection id="giving" tone="white" labelledBy="giving-title">
      <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
        <div className="space-y-8">
          <SectionHeading
            id="giving-title"
            number="06"
            eyebrow="Online giving"
            title="Gifts go straight to your church"
            description="Publish giving campaigns on your church website. Donors pay your church's own UPI or bank account. FaithSouls never receives or holds the money."
          />
          <div className="rounded-[10px] border-l-4 border-primary bg-background p-6">
            <p className="flex items-center gap-2 font-heading text-lg text-foreground">
              <Landmark className="size-5 text-primary" aria-hidden="true" />
              Directly to the church
            </p>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              <CheckItem>Funds go directly to your church&apos;s account</CheckItem>
              <CheckItem>FaithSouls does not receive or hold donations</CheckItem>
              <CheckItem>Card payments to churches are not available</CheckItem>
            </ul>
          </div>
          <p className="text-sm text-muted-foreground">
            Giving is included in Starter and Pro, in Indian Rupees. It is not part of the free trial.
          </p>
          <ExploreLink href="/features/online-giving">Learn About Online Giving</ExploreLink>
        </div>
        <GivingFlow />
      </div>
    </MarketingSection>
  );
}

export function GivingFlow({ headingLevel: H = "h3" }: { headingLevel?: "h3" | "h4" }) {
  return (
    <ol className="relative space-y-4 before:absolute before:bottom-8 before:left-[2.6rem] before:top-8 before:w-px before:bg-border-strong">
      {GIVING_STEPS.map(({ icon: Icon, title, body }, index) => (
        <li key={title} className="relative flex gap-5 rounded-[10px] border border-border bg-background p-5">
          <span className="relative z-10 flex size-11 shrink-0 items-center justify-center rounded-full bg-card text-primary ring-1 ring-border">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Step {index + 1}</p>
            <H className="mt-1 font-heading text-lg text-foreground">{title}</H>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ---------------------------------------------------------------- Domains */

const DOMAIN_STAGES = [
  { label: "Add your domain", detail: "Enter a domain your church owns." },
  { label: "Add DNS records", detail: "Copy the records shown in your dashboard." },
  { label: "DNS verified", detail: "FaithSouls checks your records." },
  { label: "SSL issued", detail: "A secure certificate is prepared." },
  { label: "Live", detail: "Your website is served at your domain." },
];

export function HomeDomains() {
  return (
    <MarketingSection id="domains" labelledBy="domains-title">
      <div className="rounded-[14px] border border-border bg-card p-7 sm:p-10 lg:p-14">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading
            id="domains-title"
            number="07"
            eyebrow="Custom domains"
            title={<>Your church, at <span className="text-primary">your own address</span></>}
            description="Connect a domain your church already owns. FaithSouls guides you through DNS and checks DNS and SSL before the domain goes live."
          />
          <ProBadge />
        </div>
        <DomainStages className="mt-12 lg:grid-cols-5 lg:gap-0" />
        <p className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">
          Included in the Pro plan. You need a domain you own and access to its DNS settings.
        </p>
      </div>
    </MarketingSection>
  );
}

export function DomainStages({
  className,
  headingLevel: H = "h3",
}: {
  className?: string;
  headingLevel?: "h3" | "h4";
}) {
  return (
    <ol className={cn("grid gap-6 sm:grid-cols-2", className)}>
      {DOMAIN_STAGES.map((stage, index) => (
        <li key={stage.label} className="relative lg:pr-6">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full font-heading text-sm",
                index === DOMAIN_STAGES.length - 1 ? "bg-primary text-primary-foreground" : "bg-primary-subtle text-primary"
              )}
            >
              {index + 1}
            </span>
            {index < DOMAIN_STAGES.length - 1 ? (
              <span aria-hidden="true" className="hidden h-px flex-1 bg-border-strong lg:block" />
            ) : null}
          </div>
          <H className="mt-4 font-medium text-foreground">{stage.label}</H>
          <p className="mt-1 text-sm text-muted-foreground">{stage.detail}</p>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------ Shepherd AI */

const SHEPHERD_PROMPTS = [
  { label: "Prepare a Sermon", pos: "lg:left-[5%] lg:top-[17%]" },
  { label: "Bible Study", pos: "lg:right-[5%] lg:top-[24%]" },
  { label: "10-Minute Message", pos: "lg:left-[9%] lg:bottom-[27%]" },
];

function ShepherdVisual() {
  return (
    <div className="relative isolate overflow-hidden rounded-[2rem] bg-[hsl(214_38%_15%)] px-6 pb-8 pt-12 text-center shadow-[0_60px_100px_-50px_hsl(214_38%_10%/0.7)] sm:px-10 lg:flex lg:min-h-[35rem] lg:flex-col lg:items-center lg:justify-center lg:py-16">
      {/* Warm light and concentric arcs */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(48%_42%_at_50%_36%,hsl(var(--primary)/0.30),transparent_72%)]"
      />
      <svg aria-hidden="true" viewBox="0 0 600 600" className="absolute inset-0 -z-10 size-full" preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke="#F6EBDD" strokeOpacity="0.12">
          <circle cx="300" cy="230" r="120" />
          <circle cx="300" cy="230" r="190" strokeDasharray="2 7" />
          <circle cx="300" cy="230" r="270" />
        </g>
        {/* open book, drawn beneath the emblem */}
        <g fill="none" stroke="#E9A27F" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M300 500 C260 478 200 474 150 486 L150 428 C200 416 260 420 300 442 C340 420 400 416 450 428 L450 486 C400 474 340 478 300 500 Z" />
          <path d="M300 442 L300 500" />
        </g>
      </svg>

      <div className="relative mx-auto flex size-28 items-center justify-center rounded-full bg-[hsl(214_38%_15%)] shadow-[0_0_0_8px_rgba(246,235,221,0.06),0_0_70px_10px_hsl(var(--primary)/0.35)] sm:size-32 lg:mb-0 lg:-mt-24">
        <Image
          src="/icons/shepherd-ai-256.webp"
          alt="Shepherd AI emblem"
          width={256}
          height={256}
          className="size-full rounded-full"
        />
      </div>

      <figure className="relative mx-auto mt-8 max-w-xs lg:mt-10">
        <blockquote className="font-heading text-xl leading-snug text-[#F6EBDD] sm:text-2xl">
          &ldquo;The Lord is my shepherd; I shall not want.&rdquo;
        </blockquote>
        <figcaption className="mt-2 text-xs uppercase tracking-[0.22em] text-[#E9A27F]">Psalm 23:1</figcaption>
      </figure>

      {/* Prompts the assistant offers, placed around the emblem on large screens */}
      <ul className="relative mt-8 flex flex-wrap justify-center gap-2 lg:mt-0 lg:contents">
        {SHEPHERD_PROMPTS.map((p) => (
          <li
            key={p.label}
            className={cn(
              "rounded-full border border-[#F6EBDD]/20 bg-[#F6EBDD]/[0.07] px-4 py-2 text-xs font-medium text-[#F6EBDD] backdrop-blur-sm lg:absolute lg:text-sm",
              p.pos
            )}
          >
            {p.label}
          </li>
        ))}
      </ul>

      <div className="relative mt-8 flex w-full max-w-sm items-center justify-between gap-3 rounded-full bg-[#F6EBDD] py-2.5 pl-5 pr-2.5 text-left shadow-[0_20px_40px_-20px_rgba(0,0,0,0.6)] lg:absolute lg:inset-x-10 lg:bottom-10 lg:mx-auto lg:mt-0">
        <span className="truncate text-xs text-[#24211F]/60 sm:text-sm">Ask Shepherd about Scripture, faith, or ministry…</span>
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <ArrowRight className="size-4 -rotate-90" />
        </span>
      </div>
    </div>
  );
}

export function HomeShepherd() {
  return (
    <section
      id="shepherd-ai"
      aria-labelledby="shepherd-title"
      className="scroll-mt-20 bg-[hsl(40_45%_96%)] py-20 sm:py-24 lg:py-28"
    >
      <div className="container">
        <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 xl:gap-24">
          <div>
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.3em] text-primary">Shepherd AI</p>
            <h2
              id="shepherd-title"
              className="mt-6 text-balance font-heading text-[2.6rem] leading-[1.02] tracking-tight text-foreground sm:text-6xl lg:text-[4rem]"
            >
              A thoughtful companion for <span className="text-primary">your ministry.</span>
            </h2>
            <p className="mt-6 max-w-md text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Built into your FaithSouls workspace, Shepherd AI helps you prepare, study and ask, so the time you
              spend on ministry goes further.
            </p>

            <p className="mt-10 max-w-lg font-heading text-2xl leading-[1.35] text-foreground/45 sm:text-[1.7rem]">
              Prepare a <span className="italic text-foreground">sermon</span>. Study{" "}
              <span className="text-primary">Scripture</span> in depth. Find{" "}
              <span className="underline decoration-primary/40 decoration-2 underline-offset-[6px] text-foreground">
                faith and ministry guidance
              </span>{" "}
              when you need it.
            </p>

            <Link
              href="/features/shepherd-ai"
              className="group mt-10 inline-flex h-12 items-center gap-3 rounded-full bg-foreground px-7 text-sm font-semibold text-background transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Discover Shepherd AI
              <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
            </Link>
            <p className="mt-8 max-w-sm text-xs leading-relaxed text-muted-foreground">
              Shepherd AI is an AI assistant, not a pastor or spiritual authority. Review its responses and use your
              own judgment.
            </p>
          </div>

          <ShepherdVisual />
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- How it works */

const field = "flex h-8 flex-1 items-center rounded-md border border-border bg-white px-2.5 text-[11px] text-muted-foreground";
const smallBtn = "inline-flex h-8 shrink-0 items-center rounded-md bg-primary px-3 text-[11px] font-semibold text-primary-foreground";

const STEPS = [
  {
    title: "Create your account",
    body: "Sign up with your email and create your FaithSouls account.",
    preview: (
      <div className="flex items-center gap-2">
        <span className={field}>Email address</span>
        <span className={smallBtn}>Sign up</span>
      </div>
    ),
  },
  {
    title: "Set up your church",
    body: "Add your church name and essential details through the guided setup.",
    preview: (
      <div className="flex items-center gap-2">
        <span className={field}>Church name</span>
        <span className={smallBtn}>Continue</span>
      </div>
    ),
  },
  {
    title: "Choose your website template",
    body: "Choose from Signature, Heritage or Parish to establish your church's online presence.",
    preview: (
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Signature", "/templates/signature/preview.svg"],
          ["Heritage", "/templates/heritage/preview.svg"],
          ["Parish", "/templates/parish/preview.svg"],
        ].map(([name, src]) => (
          <div key={name}>
            <div className="relative aspect-[3/2] overflow-hidden rounded border border-border bg-muted">
              <Image src={src!} alt="" fill unoptimized sizes="80px" className="object-cover" />
            </div>
            <p className="mt-1 text-center text-[10px] font-medium text-foreground">{name}</p>
          </div>
        ))}
      </div>
    ),
  },
  {
    title: "Publish and invite",
    body: "Publish your church website and invite your members to join your workspace.",
    preview: (
      <div className="flex items-center gap-2">
        <span className={smallBtn}>Publish</span>
        <span className="inline-flex h-8 items-center rounded-md border border-border bg-white px-3 text-[11px] font-semibold text-foreground">
          Invite members
        </span>
      </div>
    ),
  },
];

export function HomeHowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className="relative scroll-mt-20 overflow-hidden bg-gradient-to-b from-[hsl(40_45%_96%)] to-[hsl(30_50%_93%)] py-20 sm:py-24 lg:py-28"
    >
      <div className="container">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.26em] text-primary">How it works</p>
          <h2
            id="how-title"
            className="mt-5 text-balance font-heading text-[2.3rem] leading-[1.06] tracking-tight text-foreground sm:text-5xl lg:text-[3.3rem]"
          >
            From sign-up to a <span className="text-primary">live church website.</span>
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
            Four simple steps to bring your church online. Create your account, set up your church and publish your
            website without complicated technical setup.
          </p>
        </div>

        <ol className="relative mt-14 grid overflow-hidden rounded-2xl border border-[hsl(30_30%_86%)] bg-white shadow-[0_30px_70px_-50px_hsl(var(--foreground)/0.35)] sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="group relative flex flex-col border-b border-[hsl(30_30%_90%)] p-6 last:border-b-0 sm:[&:nth-child(odd)]:border-r sm:[&:nth-child(3)]:border-b-0 lg:border-b-0 lg:border-r lg:last:border-r-0 lg:p-7"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[3px] origin-left scale-x-0 bg-primary transition-transform duration-500 group-hover:scale-x-100 motion-reduce:transition-none"
              />
              <div className="flex items-center gap-3">
                <span className="font-heading text-3xl leading-none text-primary/70 transition-colors group-hover:text-primary">
                  {String(index + 1).padStart(2, "0")}
                </span>
                {index < STEPS.length - 1 ? (
                  <span aria-hidden="true" className="hidden h-px flex-1 bg-gradient-to-r from-primary/40 to-primary/0 lg:block" />
                ) : null}
              </div>
              <h3 className="mt-5 font-heading text-xl leading-snug text-foreground">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              <div className="mt-auto pt-6">
                <div aria-hidden="true" className="rounded-lg border border-[hsl(30_30%_90%)] bg-[hsl(40_45%_97%)] p-3">
                  {step.preview}
                </div>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-10 flex flex-col items-center gap-5 text-center">
          <Link
            href="/how-it-works"
            className="text-sm font-semibold text-foreground underline decoration-primary/50 decoration-2 underline-offset-[6px] transition-colors hover:text-primary"
          >
            See the full walkthrough
          </Link>
          <Button asChild size="lg" className="rounded-full px-8">
            <a href={MARKETING_START_TRIAL_URL}>
              Launch Your Church Website Free
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- Final CTA */

export function FinalCta() {
  return (
    <section
      aria-labelledby="final-cta"
      className="relative overflow-hidden bg-gradient-to-b from-[#FCEBDD] to-[#FFF8F0]"
    >
      <div className="container relative z-10 pb-24 pt-12 text-center sm:pb-24 sm:pt-14 lg:pb-28 lg:pt-16">
        <p className="inline-flex items-center gap-4 text-[0.7rem] font-semibold uppercase tracking-[0.24em] text-[#D85D2D]">
          <span aria-hidden="true" className="h-px w-8 bg-[#D85D2D]/50 sm:w-12" />
          Bring your church online
          <span aria-hidden="true" className="h-px w-8 bg-[#D85D2D]/50 sm:w-12" />
        </p>
        <h2
          id="final-cta"
          className="mx-auto mt-5 max-w-3xl text-balance font-heading text-4xl leading-[1.05] tracking-tight text-[#24211F] sm:text-5xl lg:text-6xl"
        >
          Bring your church community closer.
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-base text-[#24211F]/80 sm:text-lg">
          Start your {TRIAL_DURATION_DAYS}-day free trial. No payment details are needed to begin.
        </p>
        <div className="mt-7 flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-8">
          <a
            href={MARKETING_START_TRIAL_URL}
            className="group inline-flex h-14 w-full items-center justify-center gap-3 rounded-full bg-[#D85D2D] px-9 text-base font-semibold text-white shadow-[0_16px_32px_-14px_rgba(216,93,45,0.75)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#c75224] hover:shadow-[0_20px_36px_-14px_rgba(216,93,45,0.85)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D85D2D] focus-visible:ring-offset-2 sm:w-auto"
          >
            Start Your Free Trial
            <ArrowRight className="size-5 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
          </a>
          <a
            href={MARKETING_SIGN_IN_URL}
            className="text-base font-semibold text-[#24211F] underline decoration-[#D85D2D]/60 decoration-2 underline-offset-[6px] transition-colors hover:text-[#D85D2D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D85D2D]/50"
          >
            Sign in
          </a>
        </div>
      </div>

      {/* Understated landscape: a short, soft transition into the footer */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 100"
        preserveAspectRatio="xMidYMax slice"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-14 w-full sm:h-16 lg:h-20"
      >
        <path d="M0 70 C180 45 340 55 520 70 C720 88 900 82 1100 62 C1240 48 1350 52 1440 60 L1440 100 L0 100 Z" fill="#F7D9C2" opacity="0.7" />
        <path d="M0 88 C200 72 420 82 640 92 C860 100 1100 80 1440 84 L1440 100 L0 100 Z" fill="#F3C9A9" opacity="0.65" />
        <g fill="#EBB48D" opacity="0.8">
          <rect x="1235" y="58" width="52" height="42" />
          <path d="M1229 60 L1261 44 L1293 60 Z" />
          <rect x="1250" y="34" width="22" height="26" />
          <path d="M1247 36 L1261 20 L1275 36 Z" />
          <rect x="1259" y="6" width="4" height="16" />
          <rect x="1254" y="11" width="14" height="3" />
          <circle cx="1200" cy="82" r="13" />
          <circle cx="1330" cy="80" r="15" />
        </g>
      </svg>
    </section>
  );
}






