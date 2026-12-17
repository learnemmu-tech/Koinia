import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  FileText,
  Globe,
  HandHeart,
  Landmark,
  MessagesSquare,
  Mic2,
  Music,
  PlayCircle,
  QrCode,
  Receipt,
  ShieldCheck,
  Smartphone,
  Users,
  type LucideIcon,
} from "lucide-react";

import { MarketingSection, ProBadge, SectionHeading } from "@/components/marketing/marketing-section";
import { Button } from "@/components/ui/button";
import { COMING_SOON, MARKETING_START_TRIAL_URL } from "@/config/marketing";
import { SHEPHERD_TRIAL_DAYS, TRIAL_DURATION_DAYS } from "@/lib/subscription/trial";
import { listTemplateManifests } from "@/lib/templates/registry";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ Hero */

function MosaicTile({
  src,
  alt,
  label,
  icon: Icon,
  className,
  sizes,
  priority,
}: {
  src: string;
  alt: string;
  label: string;
  icon: LucideIcon;
  className?: string;
  sizes: string;
  priority?: boolean;
}) {
  return (
    <figure className={cn("relative overflow-hidden rounded-[10px] bg-muted", className)}>
      <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-foreground/55 via-foreground/0 to-transparent" />
      <figcaption className="absolute bottom-3 left-3 inline-flex items-center gap-2 rounded-full bg-card/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-sm">
        <Icon className="size-3.5 text-primary" aria-hidden="true" />
        {label}
      </figcaption>
    </figure>
  );
}

export function HomeHero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden pb-20 pt-16 sm:pt-20 lg:pb-28 lg:pt-24">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[34rem] bg-[radial-gradient(60%_60%_at_50%_0%,hsl(var(--primary-subtle))_0%,transparent_70%)]"
      />
      <div className="container">
        <div className="mx-auto max-w-5xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-card/70 px-3 py-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.1em] text-primary sm:px-4 sm:text-xs sm:tracking-[0.16em]">
            Church website · Ministry content · Community
          </p>
          <h1
            id="hero-title"
            className="mt-8 text-balance font-heading text-[2.6rem] leading-[1.02] tracking-tight text-foreground sm:text-6xl lg:text-[4.5rem]"
          >
            Your Church. Your Community.{" "}
            <span className="text-primary lg:block">One Connected Platform.</span>
          </h1>
          <p className="mx-auto mt-7 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl">
            FaithSouls gives your church a professional website, a home for your sermons and worship
            songs, and simple tools to organise events, care for members, and connect with your
            community — all managed from one dashboard.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="w-full rounded-full px-7 sm:w-auto">
              <a href={MARKETING_START_TRIAL_URL}>Start Your Free Trial</a>
            </Button>
            <Button asChild size="lg" variant="outline" className="w-full rounded-full bg-card/60 px-7 sm:w-auto">
              <Link href="/features">
                Explore the Platform <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
          <p className="mt-5 text-sm text-muted-foreground">
            {TRIAL_DURATION_DAYS}-day free trial · No payment details needed to start
          </p>
        </div>

        <div className="mx-auto mt-16 max-w-6xl lg:mt-20">
          <div className="grid auto-rows-[9.5rem] grid-cols-2 gap-3 sm:auto-rows-[12rem] sm:gap-4 lg:grid-cols-12 lg:auto-rows-[13.5rem]">
            <MosaicTile
              src="/templates/parish/hero.jpg"
              alt="A white wooden church among trees, from the Parish template image library"
              label="Your church website"
              icon={Globe}
              priority
              sizes="(min-width: 1024px) 42vw, 100vw"
              className="col-span-2 row-span-2 lg:col-span-5"
            />
            <MosaicTile
              src="/templates/heritage/songs-worship.jpg"
              alt="A worship team singing with guitar and piano"
              label="Worship songs"
              icon={Music}
              sizes="(min-width: 1024px) 33vw, 50vw"
              className="lg:col-span-4"
            />
            <MosaicTile
              src="/templates/parish/defaults/about.webp"
              alt="A pastor warmly greeting a church member"
              label="Members and care"
              icon={Users}
              sizes="(min-width: 1024px) 25vw, 50vw"
              className="row-span-2 lg:col-span-3"
            />
            <MosaicTile
              src="/templates/heritage/community-chat.jpg"
              alt="Church members talking together over coffee"
              label="Community"
              icon={MessagesSquare}
              sizes="(min-width: 1024px) 33vw, 50vw"
              className="lg:col-span-4"
            />
          </div>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            Photography from the image library included with FaithSouls website templates.
          </p>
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
    href: "/features#website",
  },
  {
    title: "Ministry content",
    body: "One organised library for what your church teaches and sings.",
    items: ["Songs and sermons", "Articles, videos, Shorts, and books"],
    href: "/features#content",
  },
  {
    title: "Community",
    body: "Know your people and keep them connected between Sundays.",
    items: ["Members and groups", "Prayer requests and chat"],
    href: "/features#community",
  },
  {
    title: "Activities",
    body: "Publish services and gatherings so people know what's on.",
    items: ["Upcoming and past events", "Registration on Pro"],
    href: "/features#events",
  },
  {
    title: "Giving",
    body: "Gifts go straight to your church by UPI or bank transfer.",
    items: ["UPI QR and UPI ID", "Bank transfer"],
    href: "/features#giving",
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

/* ------------------------------------------------------------- Templates */

const PAGE_LABELS: Partial<Record<string, string>> = {
  about: "About",
  sermons: "Sermons",
  events: "Events",
  ministries: "Ministries",
  articles: "Articles",
  videos: "Videos",
  give: "Give",
  prayer: "Prayer",
  contact: "Contact",
};

export function HomeTemplates() {
  const templates = listTemplateManifests().filter((template) => template.implemented);
  return (
    <MarketingSection id="templates" tone="navy" labelledBy="templates-title">
      <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <SectionHeading
          id="templates-title"
          dark
          number="02"
          eyebrow="Website templates"
          title="A website your church can be proud of"
          description="Choose a template. Your pages fill with the sermons, events, and ministries you publish, and you can switch templates later."
        />
        <Button asChild variant="outline" className="w-fit shrink-0 rounded-full border-background/30 bg-transparent text-background hover:bg-background/10 hover:text-background">
          <Link href="/features#website">About church websites</Link>
        </Button>
      </div>
      <ul className="mt-14 grid gap-8 md:grid-cols-3 lg:gap-10">
        {templates.map((template, index) => {
          const pages = template.supportedSections
            .map((section) => PAGE_LABELS[section])
            .filter((label): label is string => Boolean(label));
          return (
            <li key={template.id} className={cn(index === 1 && "md:mt-12")}>
              <TemplateArt
                id={template.id}
                name={template.name}
                className="shadow-[0_30px_60px_-30px_rgba(0,0,0,0.6)] ring-1 ring-background/10"
              />
              <div className="mt-6 flex items-baseline justify-between gap-4">
                <h3 className="font-heading text-2xl text-background">{template.name}</h3>
                <span className="text-xs uppercase tracking-[0.16em] text-background/50">Template {index + 1}</span>
              </div>
              <p className="mt-2 text-background/70">{template.description}</p>
              {pages.length ? (
                <p className="mt-4 text-sm leading-relaxed text-background/60">
                  <span className="sr-only">Pages included: </span>
                  {pages.join(" · ")}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="mt-10 text-xs text-background/50">
        Photography shown is the default imagery each template ships with. Signature uses your church&apos;s own photos.
      </p>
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

/* ---------------------------------------------------------- Content bento */

export function HomeContentBento() {
  return (
    <MarketingSection id="content" labelledBy="content-title">
      <SectionHeading
        id="content-title"
        number="03"
        eyebrow="Ministry content"
        title="Everything you teach and sing, in one library"
        description="Publish once from your dashboard. Your content appears on your church website for your congregation to find all week."
      />
      <div className="mt-14 grid gap-4 md:grid-cols-4 md:grid-rows-[repeat(2,minmax(13rem,auto))]">
        <article className="relative overflow-hidden rounded-[10px] bg-foreground text-background md:col-span-2 md:row-span-2">
          <Image
            src="/templates/heritage/library-fallback.jpg"
            alt=""
            fill
            sizes="(min-width: 768px) 50vw, 100vw"
            className="object-cover opacity-45"
          />
          <div className="relative flex h-full min-h-[20rem] flex-col justify-end p-7 sm:p-9">
            <Mic2 className="size-6 text-primary-subtle" aria-hidden="true" />
            <h3 className="mt-4 font-heading text-3xl">Sermons</h3>
            <p className="mt-2 max-w-sm text-background/80">
              Keep every message available after Sunday, with its own page on your church website.
            </p>
          </div>
        </article>
        <article className="flex flex-col justify-between rounded-[10px] bg-primary p-7 text-primary-foreground md:col-span-2">
          <Music className="size-6" aria-hidden="true" />
          <div>
            <h3 className="mt-6 font-heading text-2xl">Worship songs</h3>
            <p className="mt-2 text-primary-foreground/85">
              A shared song library for your worship team and congregation.
            </p>
          </div>
        </article>
        <BentoTile icon={FileText} title="Articles" body="Devotionals, updates, and Christian resources." />
        <BentoTile icon={PlayCircle} title="Videos and Shorts" body="Teaching and highlights in one place." />
      </div>
      <div className="mt-4 flex flex-col gap-4 rounded-[10px] border border-border bg-card p-7 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary">
            <BookOpen className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-heading text-xl text-foreground">Books</h3>
            <p className="text-muted-foreground">Share recommended reading with your congregation.</p>
          </div>
        </div>
        <Link href="/features#content" className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline">
          See content features <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </MarketingSection>
  );
}

function BentoTile({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <article className="flex flex-col justify-between rounded-[10px] border border-border bg-card p-7">
      <Icon className="size-6 text-primary" aria-hidden="true" />
      <div>
        <h3 className="mt-6 font-heading text-xl text-foreground">{title}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{body}</p>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------- Community */

const COMMUNITY = [
  { icon: Users, title: "Members", body: "Bring your congregation into one place, with roles for your church team." },
  { icon: Building2, title: "Groups and ministries", body: "Organise small groups, teams, and ministries." },
  { icon: HandHeart, title: "Prayer requests", body: "Members share requests, and your team moderates them." },
  { icon: MessagesSquare, title: "Community chat", body: "Church and group conversations, on paid plans." },
];

export function HomeCommunity() {
  return (
    <section id="community" aria-labelledby="community-title" className="scroll-mt-20 border-y border-border bg-surface-raised">
      <div className="grid lg:grid-cols-2">
        <div className="relative min-h-[18rem] sm:min-h-[24rem] lg:min-h-full">
          <Image
            src="/templates/parish/defaults/sermon-1.webp"
            alt="Church members holding hands in a circle of prayer"
            fill
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="object-cover"
          />
        </div>
        <div className="px-5 py-20 sm:px-10 lg:px-16 lg:py-28 xl:px-24">
          <SectionHeading
            id="community-title"
            number="04"
            eyebrow="Church community"
            title="Care for your church family between Sundays"
          />
          <dl className="mt-12 grid gap-x-10 gap-y-9 sm:grid-cols-2">
            {COMMUNITY.map(({ icon: Icon, title, body }) => (
              <div key={title} className="border-l-2 border-primary/40 pl-5">
                <dt className="flex items-center gap-2 font-heading text-lg text-foreground">
                  <Icon className="size-4 text-primary" aria-hidden="true" />
                  {title}
                </dt>
                <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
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
              <CheckItem>Within your plan's limits</CheckItem>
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
    </MarketingSection>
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
              <CheckItem>Funds go directly to your church's account</CheckItem>
              <CheckItem>FaithSouls does not receive or hold donations</CheckItem>
              <CheckItem>Card payments to churches are not available</CheckItem>
            </ul>
          </div>
          <p className="text-sm text-muted-foreground">
            Giving is included in Starter and Pro, in Indian Rupees. It is not part of the free trial.
          </p>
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

const SHEPHERD_SCOPE = [
  "Scripture and Bible study",
  "Questions about the Christian faith",
  "Sermon and ministry preparation",
  "Prayer guidance",
  "Help using FaithSouls",
];

export function HomeShepherd() {
  return (
    <MarketingSection id="shepherd-ai" tone="navy" labelledBy="shepherd-title">
      <div className="grid gap-12 lg:grid-cols-[auto_1fr] lg:items-center lg:gap-20">
        <Image
          src="/icons/shepherd-ai-256.webp"
          alt="Shepherd AI emblem"
          width={256}
          height={256}
          className="mx-auto size-40 rounded-full sm:size-52 lg:mx-0"
        />
        <div>
          <SectionHeading
            id="shepherd-title"
            dark
            number="08"
            eyebrow="Shepherd AI"
            title="An assistant for ministry preparation"
            description="Shepherd AI is built into your FaithSouls workspace and stays focused on faith and ministry."
          />
          <ul className="mt-8 flex flex-wrap gap-2.5">
            {SHEPHERD_SCOPE.map((item) => (
              <li key={item} className="rounded-full border border-background/20 px-4 py-2 text-sm text-background/85">
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-8 max-w-2xl text-sm leading-relaxed text-background/60">
            Shepherd AI is an AI assistant, not a pastor or spiritual authority. Review its answers before
            you use them. Available for the first {SHEPHERD_TRIAL_DAYS} days of the trial; usage on paid
            plans depends on your plan.
          </p>
        </div>
      </div>
    </MarketingSection>
  );
}

/* ----------------------------------------------------------- How it works */

const STEPS = [
  { title: "Create your account", body: "Sign up with your email. No payment details needed." },
  { title: "Set up your church", body: "Add your church details in a short guided setup." },
  { title: "Choose a template", body: "Pick Signature, Heritage, or Parish for your website." },
  { title: "Publish and invite", body: "Add content and invite your members from your dashboard." },
];

export function HomeHowItWorks() {
  return (
    <MarketingSection id="how-it-works" labelledBy="how-title">
      <SectionHeading
        id="how-title"
        number="09"
        eyebrow="How it works"
        title="From sign-up to a live church website"
        align="center"
      />
      <ol className="relative mt-16 grid gap-10 md:grid-cols-4 md:gap-6">
        <span aria-hidden="true" className="absolute left-[12.5%] right-[12.5%] top-6 hidden h-px bg-border-strong md:block" />
        {STEPS.map((step, index) => (
          <li key={step.title} className="relative text-center">
            <span className="relative mx-auto flex size-12 items-center justify-center rounded-full border border-primary/40 bg-background font-heading text-lg text-primary">
              {index + 1}
            </span>
            <h3 className="mt-5 font-heading text-xl text-foreground">{step.title}</h3>
            <p className="mx-auto mt-2 max-w-[16rem] text-sm text-muted-foreground">{step.body}</p>
          </li>
        ))}
      </ol>
    </MarketingSection>
  );
}

/* ------------------------------------------------------------ Coming soon */

export function HomeComingSoon() {
  return (
    <MarketingSection id="coming-soon" tone="raised" labelledBy="coming-soon-title" className="py-16 sm:py-20 lg:py-20">
      <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:items-start">
        <SectionHeading
          id="coming-soon-title"
          number="11"
          eyebrow="Coming soon"
          title="What we're building next"
          description="Planned, not yet available to purchase. We'll announce each one when it's ready."
        />
        <ul className="grid gap-px overflow-hidden rounded-[10px] border border-dashed border-border-strong bg-border sm:grid-cols-2">
          {COMING_SOON.map((item) => (
            <li key={item.title} className="bg-surface-raised p-6">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-heading text-lg text-foreground">{item.title}</h3>
                <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[0.7rem] font-medium uppercase tracking-wider text-muted-foreground">
                  Soon
                </span>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{item.description}</p>
            </li>
          ))}
        </ul>
      </div>
    </MarketingSection>
  );
}

/* -------------------------------------------------------------- Final CTA */

export function FinalCta() {
  return (
    <section aria-labelledby="final-cta" className="bg-primary text-primary-foreground">
      <div className="container py-20 text-center sm:py-24 lg:py-28">
        <h2 id="final-cta" className="mx-auto max-w-3xl text-balance font-heading text-4xl leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
          Bring your church community closer.
        </h2>
        <p className="mx-auto mt-6 max-w-xl text-lg text-primary-foreground/85">
          Start your {TRIAL_DURATION_DAYS}-day free trial. No payment details are needed to begin.
        </p>
        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button asChild size="lg" className="w-full rounded-full bg-card px-8 text-foreground hover:bg-background sm:w-auto">
            <a href={MARKETING_START_TRIAL_URL}>Start Your Free Trial</a>
          </Button>
          <Button asChild size="lg" variant="ghost" className="w-full rounded-full px-7 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground sm:w-auto">
            <Link href="/pricing">View pricing</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
