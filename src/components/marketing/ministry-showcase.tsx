"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  FileText,
  Headphones,
  Mic2,
  Music,
  Play,
  PlayCircle,
  Video,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

type TabId = "sermons" | "songs" | "articles" | "videos" | "books";

const TABS: readonly {
  id: TabId;
  title: string;
  description: string;
  chips: readonly string[];
  icon: LucideIcon;
  crumb: string;
}[] = [
  {
    id: "sermons",
    title: "Sermons",
    description:
      "Publish each message with its speaker, scripture reference and audio or video link, on its own page of your church website.",
    chips: ["Audio", "Video link", "Scripture"],
    icon: Mic2,
    crumb: "Sermons",
  },
  {
    id: "songs",
    title: "Worship Songs",
    description:
      "Build a worship song library with lyrics, translations, categories and optional audio or YouTube links.",
    chips: ["Lyrics", "Translation", "Categories"],
    icon: Music,
    crumb: "Worship songs",
  },
  {
    id: "articles",
    title: "Articles",
    description:
      "Share devotionals and church news with a cover image, author and category, with a featured spot for what matters most.",
    chips: ["Cover image", "Featured", "Categories"],
    icon: FileText,
    crumb: "Articles",
  },
  {
    id: "videos",
    title: "Videos & Shorts",
    description:
      "Link your church's videos from YouTube and present them beside your sermons, songs and articles.",
    chips: ["Video links", "Captions"],
    icon: PlayCircle,
    crumb: "Videos & Shorts",
  },
  {
    id: "books",
    title: "Books",
    description:
      "List digital and physical books with a cover, author and description in a catalog your congregation can browse.",
    chips: ["Digital", "Physical", "Catalog"],
    icon: BookOpen,
    crumb: "Books",
  },
];

/* ------------------------------------------------------------ Primitives */

function Badge({ children, tone = "primary" }: { children: ReactNode; tone?: "primary" | "muted" | "dark" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium",
        tone === "primary" && "bg-primary/10 text-primary",
        tone === "muted" && "bg-foreground/[0.06] text-muted-foreground",
        tone === "dark" && "bg-foreground text-background"
      )}
    >
      {children}
    </span>
  );
}

function Photo({ src, alt = "", className, sizes = "30vw" }: { src: string; alt?: string; className?: string; sizes?: string }) {
  return (
    <div className={cn("relative shrink-0 overflow-hidden bg-muted", className)}>
      <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" />
    </div>
  );
}

function PlayDot({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center justify-center rounded-full bg-card/95 text-primary shadow-md", className)}>
      <Play className="size-1/2 translate-x-px fill-current" aria-hidden="true" />
    </span>
  );
}

const WAVE = [5, 9, 14, 8, 18, 12, 22, 10, 16, 24, 12, 8, 19, 26, 14, 9, 20, 13, 7, 17, 23, 11, 15, 8, 12, 19, 10, 6];

function Waveform() {
  return (
    <div className="flex items-center gap-3 rounded-md border border-border bg-card px-3 py-2">
      <PlayDot className="size-8 bg-primary text-primary-foreground" />
      <div aria-hidden="true" className="flex h-7 flex-1 items-center gap-[3px]">
        {WAVE.map((h, i) => (
          <span key={i} className={cn("w-[3px] rounded-full", i < 11 ? "bg-primary" : "bg-foreground/20")} style={{ height: h }} />
        ))}
      </div>
      <span className="text-[11px] tabular-nums text-muted-foreground">32:18</span>
    </div>
  );
}

function BrowserFrame({ crumb, children, className }: { crumb: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-foreground/10 bg-card shadow-[0_50px_90px_-40px_hsl(var(--foreground)/0.55)]", className)}>
      <div className="flex items-center gap-3 border-b border-border bg-[hsl(30_25%_95%)] px-4 py-2.5">
        <span aria-hidden="true" className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-[#e8806b]" />
          <span className="size-2.5 rounded-full bg-[#e6bb5c]" />
          <span className="size-2.5 rounded-full bg-[#7cbf7a]" />
        </span>
        <div className="mx-auto flex h-6 w-full max-w-[18rem] items-center justify-center rounded-md bg-card px-3 text-[11px] text-muted-foreground">
          FaithSouls dashboard · {crumb}
        </div>
        <span className="hidden w-12 sm:block" aria-hidden="true" />
      </div>
      {children}
    </div>
  );
}

function PhoneFrame({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  return (
    <div
      className={cn(
        "w-[9.5rem] overflow-hidden rounded-[1.6rem] border-[5px] border-foreground bg-card shadow-[0_30px_60px_-24px_hsl(var(--foreground)/0.6)] xl:w-40",
        className
      )}
    >
      <div className="flex justify-center bg-card pb-1 pt-1.5">
        <span className="h-1 w-10 rounded-full bg-foreground/80" />
      </div>
      <p className="px-3 pb-1.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

/** Two-pane CMS layout: list on the left, selected item on the right. */
function Panes({ list, detail, heading, count }: { list: ReactNode; detail: ReactNode; heading: string; count: string }) {
  return (
    <div className="grid md:grid-cols-[13.5rem_minmax(0,1fr)] lg:h-[27rem]">
      <div className="hidden border-r border-border bg-[hsl(30_25%_97%)] md:block">
        <div className="flex items-center justify-between px-3.5 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{heading}</p>
          <p className="text-[10px] text-muted-foreground">{count}</p>
        </div>
        <ul className="space-y-1 px-2 pb-3">{list}</ul>
      </div>
      <div className="min-w-0 overflow-hidden">{detail}</div>
    </div>
  );
}

function Row({ selected, thumb, title, sub }: { selected?: boolean; thumb: ReactNode; title: string; sub: string }) {
  return (
    <li
      className={cn(
        "flex items-center gap-2.5 rounded-md border p-1.5",
        selected ? "border-primary/30 bg-card shadow-sm" : "border-transparent"
      )}
    >
      {thumb}
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-foreground">{title}</p>
        <p className="truncate text-[10px] text-muted-foreground">{sub}</p>
      </div>
    </li>
  );
}

const thumbBox = "size-9 rounded";
function IconThumb({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
      <Icon className="size-4" aria-hidden="true" />
    </span>
  );
}

/* ------------------------------------------------------------ Previews */

function Sermons() {
  return (
    <>
      <BrowserFrame crumb="Sermons" className="lg:mr-14">
        <Panes
          heading="Sermons"
          count="3"
          list={
            <>
              <Row selected thumb={<Photo src="/templates/heritage/featured-sermon.jpg" className={thumbBox} sizes="40px" />} title="Walking in Faith" sub="Hebrews 11:1–6" />
              <Row thumb={<Photo src="/templates/parish/defaults/sermon-2.webp" className={thumbBox} sizes="40px" />} title="A Light in the Waiting" sub="Psalm 27" />
              <Row thumb={<Photo src="/templates/parish/defaults/sermon-3.webp" className={thumbBox} sizes="40px" />} title="Grace That Meets Us" sub="Ephesians 2:1–10" />
            </>
          }
          detail={
            <div className="p-4 sm:p-5">
              <div className="relative aspect-[16/8] overflow-hidden rounded-lg">
                <Photo src="/templates/heritage/featured-sermon.jpg" className="absolute inset-0" sizes="(min-width: 1024px) 34vw, 90vw" alt="Sermon cover" />
                <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-foreground/60 to-transparent" />
                <PlayDot className="absolute left-4 bottom-4 size-10" />
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <Badge>Hebrews 11:1–6</Badge>
                <Badge tone="muted">Published</Badge>
              </div>
              <h4 className="mt-2 font-heading text-xl text-foreground sm:text-2xl">Walking in Faith</h4>
              <p className="text-xs text-muted-foreground">Speaker: Pastor Samuel · 14 Dec 2026</p>
              <div className="mt-3">
                <Waveform />
              </div>
              <div className="mt-3 flex gap-2 text-[11px] font-medium text-foreground">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-foreground/[0.05] px-2.5 py-1">
                  <Headphones className="size-3.5 text-primary" aria-hidden="true" /> Audio available
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-foreground/[0.05] px-2.5 py-1">
                  <Video className="size-3.5 text-primary" aria-hidden="true" /> Video link
                </span>
              </div>
            </div>
          }
        />
      </BrowserFrame>
      <PhoneFrame label="Church website" className="absolute bottom-6 right-0 hidden lg:block">
        <Photo src="/templates/heritage/featured-sermon.jpg" className="mx-2 aspect-[4/3] rounded-md" sizes="160px" />
        <div className="px-3 pb-3 pt-2">
          <Badge>Hebrews 11:1–6</Badge>
          <p className="mt-1.5 font-heading text-sm leading-tight text-foreground">Walking in Faith</p>
          <p className="text-[9px] text-muted-foreground">Pastor Samuel</p>
          <div className="mt-2 flex items-center gap-1.5 rounded-full bg-primary px-2 py-1.5 text-primary-foreground">
            <Play className="size-2.5 fill-current" aria-hidden="true" />
            <span className="h-1 flex-1 rounded-full bg-primary-foreground/40" />
            <span className="text-[8px]">32:18</span>
          </div>
        </div>
      </PhoneFrame>
    </>
  );
}

const SONGS = [
  ["Amazing Grace", "John Newton", "Worship"],
  ["Holy, Holy, Holy", "Reginald Heber", "Praise"],
  ["It Is Well", "Horatio Spafford", "Worship"],
  ["Joy to the World", "Isaac Watts", "Christmas"],
] as const;

function Songs() {
  return (
    <>
      <BrowserFrame crumb="Worship songs" className="lg:mr-14">
        <Panes
          heading="Songs"
          count="4"
          list={SONGS.map(([title, artist], i) => (
            <Row key={title} selected={i === 0} thumb={<IconThumb icon={Music} />} title={title} sub={artist} />
          ))}
          detail={
            <div className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge>Worship</Badge>
                <Badge tone="muted">Published</Badge>
              </div>
              <h4 className="mt-2 font-heading text-xl text-foreground sm:text-2xl">Amazing Grace</h4>
              <p className="text-xs text-muted-foreground">John Newton</p>
              <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border">
                <div className="bg-card p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Lyrics</p>
                  <p className="mt-2 whitespace-pre-line text-[13px] leading-7 text-foreground">
                    {"Amazing grace, how sweet the sound\nThat saved a wretch like me\nI once was lost, but now am found\nWas blind, but now I see"}
                  </p>
                </div>
                <div className="bg-[hsl(30_25%_97%)] p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Translation</p>
                  <p className="mt-2 whitespace-pre-line text-[13px] leading-7 text-muted-foreground">
                    {"Sublime gracia del Señor\nQue a un infeliz salvó\nFui ciego mas hoy veo yo\nPerdido y Él me halló"}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex gap-2 text-[11px] font-medium text-foreground">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-foreground/[0.05] px-2.5 py-1">
                  <Headphones className="size-3.5 text-primary" aria-hidden="true" /> Audio
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-foreground/[0.05] px-2.5 py-1">
                  <Video className="size-3.5 text-primary" aria-hidden="true" /> YouTube link
                </span>
              </div>
            </div>
          }
        />
      </BrowserFrame>
      <PhoneFrame label="Church website" className="absolute bottom-6 right-0 hidden lg:block">
        <div className="px-3 pb-3">
          <Badge>Worship</Badge>
          <p className="mt-1.5 font-heading text-sm text-foreground">Amazing Grace</p>
          <p className="whitespace-pre-line pt-2 text-[10px] leading-5 text-foreground">
            {"Amazing grace, how sweet\nthe sound\nThat saved a wretch\nlike me\nI once was lost, but now\nam found"}
          </p>
          <div className="mt-2 border-t border-border pt-2 text-[9px] text-muted-foreground">Translation available</div>
        </div>
      </PhoneFrame>
    </>
  );
}

const ARTICLE_ROWS = [
  ["Staying Rooted in a Season of Change", "Devotional", "/templates/heritage/library-fallback.jpg"],
  ["Welcoming New Families", "Church life", "/templates/heritage/ministry-fallback.jpg"],
  ["Serving Together This Advent", "Updates", "/templates/heritage/about-fallback.jpg"],
] as const;

function Articles() {
  return (
    <>
      <BrowserFrame crumb="Articles" className="lg:mr-14">
        <Panes
          heading="Articles"
          count="3"
          list={ARTICLE_ROWS.map(([title, cat, src], i) => (
            <Row key={title} selected={i === 0} thumb={<Photo src={src} className={thumbBox} sizes="40px" />} title={title} sub={cat} />
          ))}
          detail={
            <div>
              <div className="relative aspect-[16/7] overflow-hidden">
                <Photo src="/templates/heritage/library-fallback.jpg" className="absolute inset-0" sizes="(min-width: 1024px) 36vw, 90vw" alt="Article cover" />
              </div>
              <div className="p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="dark">Featured</Badge>
                  <Badge>Devotional</Badge>
                  <Badge tone="muted">Published</Badge>
                </div>
                <h4 className="mt-2 font-heading text-xl leading-tight text-foreground sm:text-2xl">
                  Staying Rooted in a Season of Change
                </h4>
                <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                  When everything around us shifts, Scripture gives us a place to stand. A short reflection for the week
                  ahead, with a verse to carry with you.
                </p>
                <p className="mt-3 text-[11px] text-muted-foreground">By Pastor Samuel · John 15:5</p>
              </div>
            </div>
          }
        />
      </BrowserFrame>
      <PhoneFrame label="Church website" className="absolute bottom-6 right-0 hidden lg:block">
        <Photo src="/templates/heritage/library-fallback.jpg" className="mx-2 aspect-[16/10] rounded-md" sizes="160px" />
        <div className="px-3 pb-3 pt-2">
          <Badge>Devotional</Badge>
          <p className="mt-1.5 font-heading text-sm leading-tight text-foreground">Staying Rooted in a Season of Change</p>
          <p className="mt-1 text-[9px] text-muted-foreground">By Pastor Samuel</p>
          <div className="mt-2 space-y-1">
            <span className="block h-1 rounded-full bg-foreground/10" />
            <span className="block h-1 w-5/6 rounded-full bg-foreground/10" />
            <span className="block h-1 w-2/3 rounded-full bg-foreground/10" />
          </div>
        </div>
      </PhoneFrame>
    </>
  );
}

const VIDEO_ROWS = [
  ["Sunday Worship Highlights", "/templates/heritage/videos-media.jpg"],
  ["Advent Message", "/templates/heritage/worship-fallback.jpg"],
  ["Community Day", "/templates/parish/defaults/service-2.webp"],
] as const;

function Videos() {
  return (
    <>
      <BrowserFrame crumb="Videos & Shorts" className="lg:mr-14">
        <Panes
          heading="Videos"
          count="3"
          list={VIDEO_ROWS.map(([title, src], i) => (
            <Row key={title} selected={i === 0} thumb={<Photo src={src} className={thumbBox} sizes="40px" />} title={title} sub="Video link" />
          ))}
          detail={
            <div className="p-4 sm:p-5">
              <div className="relative aspect-video overflow-hidden rounded-lg">
                <Photo src="/templates/heritage/videos-media.jpg" className="absolute inset-0" sizes="(min-width: 1024px) 34vw, 90vw" alt="Video thumbnail" />
                <div aria-hidden="true" className="absolute inset-0 bg-foreground/20" />
                <span className="absolute inset-0 flex items-center justify-center">
                  <PlayDot className="size-12" />
                </span>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <Badge>Video link</Badge>
                <Badge tone="muted">Published</Badge>
              </div>
              <h4 className="mt-2 font-heading text-xl text-foreground sm:text-2xl">Sunday Worship Highlights</h4>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                Link a video from YouTube, add a caption, and share it with your congregation.
              </p>
            </div>
          }
        />
      </BrowserFrame>
      <PhoneFrame label="Church website" className="absolute bottom-6 right-0 hidden lg:block">
        <div className="space-y-2 px-2 pb-3">
          <div className="relative aspect-video overflow-hidden rounded-md">
            <Photo src="/templates/heritage/videos-media.jpg" className="absolute inset-0" sizes="160px" />
            <span className="absolute inset-0 flex items-center justify-center">
              <PlayDot className="size-7" />
            </span>
          </div>
          <p className="px-1 text-[10px] font-semibold text-foreground">Sunday Worship Highlights</p>
          <div className="grid grid-cols-2 gap-2">
            {VIDEO_ROWS.slice(1).map(([title, src]) => (
              <div key={title}>
                <Photo src={src} className="aspect-[3/4] rounded-md" sizes="80px" />
                <p className="mt-1 line-clamp-1 px-0.5 text-[8px] text-muted-foreground">{title}</p>
              </div>
            ))}
          </div>
        </div>
      </PhoneFrame>
    </>
  );
}

const BOOKS = [
  { title: "Faith in Everyday Life", author: "Ruth Joseph", tone: "bg-foreground text-background", edition: "Digital + Physical" },
  { title: "Psalms for the Weary", author: "Pastor Samuel", tone: "bg-primary text-primary-foreground", edition: "Digital" },
  { title: "A Home of Prayer", author: "Daniel Mathew", tone: "bg-[hsl(35_45%_82%)] text-foreground", edition: "Physical" },
] as const;

function BookCover({ book, className }: { book: (typeof BOOKS)[number]; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("flex flex-col justify-between rounded-[3px] p-2 shadow-md ring-1 ring-black/5", book.tone, className)}
    >
      <span className="font-heading text-[0.7em] leading-tight">{book.title}</span>
      <span className="text-[0.45em] uppercase tracking-widest opacity-70">{book.author}</span>
    </div>
  );
}

function Books() {
  return (
    <>
      <BrowserFrame crumb="Books" className="lg:mr-14">
        <Panes
          heading="Books"
          count="3"
          list={BOOKS.map((b, i) => (
            <Row
              key={b.title}
              selected={i === 0}
              thumb={<BookCover book={b} className="h-9 w-7 shrink-0 !p-1 text-[9px]" />}
              title={b.title}
              sub={b.edition}
            />
          ))}
          detail={
            <div className="flex gap-5 p-4 sm:p-5">
              <BookCover book={BOOKS[0]} className="aspect-[2/3] w-28 shrink-0 text-[13px] sm:w-36 sm:text-base" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge>Digital</Badge>
                  <Badge>Physical</Badge>
                  <Badge tone="muted">Published</Badge>
                </div>
                <h4 className="mt-2 font-heading text-xl leading-tight text-foreground sm:text-2xl">Faith in Everyday Life</h4>
                <p className="text-xs text-muted-foreground">By Ruth Joseph</p>
                <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
                  A short description of the book appears here, so your congregation knows what they will find inside.
                </p>
                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-[11px]">
                  <div>
                    <dt className="text-muted-foreground">Visibility</dt>
                    <dd className="font-medium text-foreground">Public</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Language</dt>
                    <dd className="font-medium text-foreground">English</dd>
                  </div>
                </dl>
              </div>
            </div>
          }
        />
      </BrowserFrame>
      <PhoneFrame label="Book catalog" className="absolute bottom-6 right-0 hidden lg:block">
        <div className="px-2 pb-3">
          <div className="mb-2 flex gap-1 overflow-hidden text-[8px]">
            {["All", "Digital", "Physical"].map((f, i) => (
              <span key={f} className={cn("rounded-full px-1.5 py-0.5", i === 0 ? "bg-foreground text-background" : "bg-foreground/[0.06] text-muted-foreground")}>
                {f}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {BOOKS.slice(0, 2).map((b) => (
              <div key={b.title}>
                <BookCover book={b} className="aspect-[2/3] text-[10px]" />
                <p className="mt-1 line-clamp-1 text-[8px] text-muted-foreground">{b.author}</p>
              </div>
            ))}
          </div>
        </div>
      </PhoneFrame>
    </>
  );
}

const PREVIEWS: Record<TabId, () => React.JSX.Element> = {
  sermons: Sermons,
  songs: Songs,
  articles: Articles,
  videos: Videos,
  books: Books,
};

/* ------------------------------------------------------------ Section */

export function MinistryShowcase() {
  const [active, setActive] = useState<TabId>("sermons");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tab = TABS.find((t) => t.id === active) ?? TABS[0]!;
  const Preview = PREVIEWS[tab.id];

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = TABS.findIndex((t) => t.id === active);
    let next = index;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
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
      id="content"
      aria-labelledby="content-title"
      className="relative scroll-mt-20 overflow-hidden border-y border-border bg-gradient-to-br from-[hsl(40_45%_96%)] via-[hsl(32_55%_93%)] to-[hsl(20_65%_90%)] py-20 sm:py-24 lg:py-28"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_55%_at_82%_45%,hsl(var(--primary)/0.14),transparent_70%)]"
      />
      <div className="container relative">
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12 xl:gap-16">
          <div>
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.26em] text-primary">Ministry &amp; Media</p>
            <h2
              id="content-title"
              className="mt-4 text-balance font-heading text-[2rem] leading-[1.08] tracking-tight text-foreground sm:text-4xl lg:text-[2.6rem]"
            >
              Your church&apos;s message deserves to live beyond Sunday.
            </h2>
            <p className="mt-5 max-w-lg text-pretty text-[0.95rem] leading-relaxed text-muted-foreground">
              Bring sermons, worship songs, articles and video content together in one organised ministry library.
              Publish from your FaithSouls dashboard and make your church&apos;s content accessible to your
              congregation throughout the week.
            </p>

            <div
              role="tablist"
              aria-label="Ministry content"
              aria-orientation="vertical"
              onKeyDown={onKeyDown}
              className="-mx-4 mt-8 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:block lg:space-y-1.5 lg:overflow-visible lg:px-0 lg:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                    id={`content-tab-${item.id}`}
                    aria-selected={selected}
                    aria-controls="content-panel"
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActive(item.id)}
                    className={cn(
                      "group relative flex shrink-0 items-center gap-3 rounded-lg border text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none lg:w-full lg:items-start lg:p-3.5",
                      "px-3 py-2",
                      selected
                        ? "border-primary/25 bg-gradient-to-r from-primary/[0.12] to-card/70 shadow-[0_10px_30px_-18px_hsl(var(--primary)/0.6)]"
                        : "border-transparent hover:border-foreground/10 hover:bg-card/50"
                    )}
                  >
                    {selected ? (
                      <span aria-hidden="true" className="absolute inset-y-2 left-0 hidden w-[3px] rounded-r-full bg-primary lg:block" />
                    ) : null}
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-md transition-colors duration-300 lg:size-11",
                        selected ? "bg-primary text-primary-foreground" : "bg-foreground/[0.06] text-foreground/60 group-hover:text-primary"
                      )}
                    >
                      <Icon className="size-[1.15rem] lg:size-5" aria-hidden="true" />
                    </span>
                    <span className="block min-w-0">
                      <span
                        className={cn(
                          "block whitespace-nowrap font-heading text-base transition-colors lg:text-lg",
                          selected ? "text-foreground" : "text-foreground/65 group-hover:text-foreground"
                        )}
                      >
                        {item.title}
                      </span>
                      <span className={cn("mt-1 hidden text-[0.8rem] leading-relaxed text-muted-foreground", selected ? "lg:block" : "lg:line-clamp-1")}>
                        {item.description}
                      </span>
                      {selected ? (
                        <span className="mt-2 hidden flex-wrap gap-1.5 lg:flex">
                          {item.chips.map((chip) => (
                            <span key={chip} className="rounded-full bg-card px-2 py-0.5 text-[10px] font-medium text-primary ring-1 ring-primary/20">
                              {chip}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground lg:hidden">{tab.description}</p>

            <Link
              href="/features/ministry-media"
              className="group mt-8 inline-flex h-11 items-center gap-2 rounded-md bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-[0_12px_24px_-12px_hsl(var(--primary)/0.8)] transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Explore Ministry &amp; Media
              <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
            </Link>
          </div>

          <div>
            <div className="rounded-2xl border border-white/60 bg-gradient-to-br from-white/50 to-primary/[0.08] p-4 shadow-[0_30px_70px_-50px_hsl(var(--foreground)/0.4)] sm:p-8 lg:p-10">
              <div
                role="tabpanel"
                id="content-panel"
                aria-labelledby={`content-tab-${tab.id}`}
                className="relative lg:min-h-[32rem] lg:pb-8"
              >
                <div key={tab.id} className="ministry-preview-in">
                  <Preview />
                </div>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Sample content shown in a recreation of the FaithSouls dashboard and church website. Photography comes
              from the template image library.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
