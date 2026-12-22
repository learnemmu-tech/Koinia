import { BookOpen, FileText, Mic2, Music2, PlayCircle } from "lucide-react";

import { Frame, KeepExploring, Note, Photo, PrimaryLink, SampleTag, Ticks } from "@/components/marketing/feature-kit";
import { FinalCta } from "@/components/marketing/home-sections";
import { MarketingSection, SectionHeading } from "@/components/marketing/marketing-section";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";

export const metadata = buildMarketingMetadata({
  title: "Publish Sermons, Worship Songs, and Ministry Media",
  description:
    "Publish worship songs, sermons, articles, videos and books once from your FaithSouls dashboard and share them with your congregation on your church website.",
  path: "/features/ministry-media",
});

const SAMPLE_ROWS = [
  { icon: Mic2, title: "Sunday message", meta: "Sermon", status: "Published" },
  { icon: Music2, title: "Opening worship set", meta: "Song", status: "Published" },
  { icon: FileText, title: "Preparing for Advent", meta: "Article", status: "Draft" },
  { icon: PlayCircle, title: "Youth night recap", meta: "Video link", status: "Published" },
];

export default function MinistryMediaPage() {
  return (
    <>
      {/* Hero: headline over an asymmetric photo mosaic */}
      <section aria-labelledby="ministry-title" className="relative overflow-hidden border-b border-border bg-[linear-gradient(180deg,hsl(var(--primary-subtle)/0.6),transparent)] pb-20 pt-16 sm:pt-24">
        <div className="container grid gap-12 lg:grid-cols-12 lg:items-center">
          <div className="space-y-6 lg:col-span-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Ministry &amp; Media</p>
            <h1 id="ministry-title" className="text-balance font-heading text-5xl leading-[1.03] tracking-tight text-foreground sm:text-6xl">
              Teach once. Be available all week.
            </h1>
            <p className="max-w-lg text-lg leading-relaxed text-muted-foreground">
              Publish worship songs, sermons, articles, videos and books from your dashboard. They appear on your church website, so people
              can find last Sunday&apos;s message on Wednesday.
            </p>
            <PrimaryLink>Start free trial</PrimaryLink>
          </div>
          <div className="grid h-[26rem] grid-cols-6 grid-rows-6 gap-3 sm:h-[32rem] lg:col-span-6" aria-hidden="true">
            <Photo src="/templates/heritage/featured-sermon.jpg" alt="" className="col-span-4 row-span-4 rounded-[18px]" sizes="40vw" />
            <Photo src="/templates/heritage/songs-worship.jpg" alt="" className="col-span-2 row-span-3 rounded-[18px]" sizes="20vw" />
            <Photo src="/templates/heritage/library-fallback.jpg" alt="" className="col-span-2 row-span-3 rounded-[18px]" sizes="20vw" />
            <Photo src="/templates/heritage/videos-media.jpg" alt="" className="col-span-4 row-span-2 rounded-[18px]" sizes="40vw" />
          </div>
        </div>
      </section>

      {/* Songs and sermons: text over a wide photo */}
      <MarketingSection labelledBy="worship-title">
        <div className="relative overflow-hidden rounded-[22px] bg-foreground text-background">
          <Photo src="/templates/heritage/worship-fallback.jpg" alt="Worship at a church service" className="absolute inset-0 opacity-40" sizes="100vw" />
          <div className="relative grid gap-10 p-8 sm:p-14 lg:grid-cols-[1.1fr_1fr] lg:p-20">
            <SectionHeading
              id="worship-title"
              dark
              eyebrow="Songs and sermons"
              title="The heart of Sunday, kept in your library."
              description="Add a worship song or a sermon, choose what to show, and publish. Your website lists them for your congregation to return to."
            />
            <Ticks
              dark
              className="self-end"
              items={[
                "Worship songs for your congregation and worship team",
                "Sermons organised for your church to revisit",
                "Publish when ready, or keep as a draft",
              ]}
            />
          </div>
        </div>
      </MarketingSection>

      {/* Management: sample dashboard list + narrative */}
      <MarketingSection tone="raised" labelledBy="manage-title">
        <div className="grid gap-14 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <Frame title="Your dashboard · Content" caption="Sample content. Illustrates the workflow, not a screenshot.">
            <ul className="divide-y divide-border">
              {SAMPLE_ROWS.map(({ icon: Icon, title, meta, status }) => (
                <li key={title} className="flex items-center gap-4 px-5 py-4">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary-subtle text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-foreground">{title}</span>
                    <span className="text-xs text-muted-foreground">{meta}</span>
                  </span>
                  <span className={status === "Draft" ? "text-xs font-semibold text-muted-foreground" : "text-xs font-semibold text-success"}>{status}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-end border-t border-border px-5 py-3">
              <SampleTag />
            </div>
          </Frame>
          <div className="space-y-8">
            <SectionHeading
              id="manage-title"
              eyebrow="From idea to your website"
              title="Create, organise, publish."
              description="You work in one place. Add the item, review it as a draft, then publish. Visitors and members reach it from the matching page on your website."
            />
            <dl className="grid gap-6 sm:grid-cols-3">
              {[
                ["Create", "Add the title, details and media link."],
                ["Manage", "Edit, unpublish or keep as a draft."],
                ["Share", "Published items show on your website."],
              ].map(([term, text]) => (
                <div key={term}>
                  <dt className="font-heading text-xl text-foreground">{term}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </MarketingSection>

      {/* Articles + videos: two unequal columns */}
      <MarketingSection labelledBy="articles-title">
        <h2 id="articles-title" className="sr-only">
          Articles and videos
        </h2>
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <div className="relative min-h-[22rem] overflow-hidden rounded-[18px]">
            <Photo src="/templates/heritage/sermon-fallback.jpg" alt="" className="absolute inset-0" sizes="60vw" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-foreground/90 to-transparent p-8 pt-32 text-background">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-subtle">Articles</p>
              <p className="mt-2 max-w-md font-heading text-3xl">Christian resources, written for your people.</p>
            </div>
          </div>
          <div className="flex flex-col justify-between gap-8 rounded-[18px] bg-primary-subtle p-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Videos</p>
              <p className="mt-2 font-heading text-3xl text-foreground">Share video links, including Shorts.</p>
            </div>
            <p className="text-sm leading-relaxed text-foreground/75">
              Add videos and Shorts to your library so they sit beside your sermons instead of getting lost in a feed.
            </p>
          </div>
        </div>
      </MarketingSection>

      {/* Books: navy statement */}
      <MarketingSection tone="navy" labelledBy="books-title">
        <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
          <BookOpen className="size-14 text-primary-subtle" aria-hidden="true" />
          <div className="space-y-8">
            <SectionHeading
              id="books-title"
              dark
              eyebrow="Books"
              title="A shelf for your congregation."
              description="Add books to your church library. Choose whether a book is public or for members only, and whether it is digital, physical or both."
            />
            <Note dark label="Plans">
              Content limits depend on your plan. See Pricing for what each plan includes.
            </Note>
          </div>
        </div>
      </MarketingSection>

      <MarketingSection labelledBy="explore-title">
        <h2 id="explore-title" className="font-heading text-3xl text-foreground sm:text-4xl">
          Where your content goes next
        </h2>
        <div className="mt-8">
          <KeepExploring
            items={[
              { href: "/features/church-websites", label: "Church Websites", line: "The pages that present your library." },
              { href: "/features/shepherd-ai", label: "Shepherd AI", line: "Help preparing sermons and studies." },
              { href: "/features/church-community", label: "Church Community", line: "Members who come back for it." },
              { href: "/pricing", label: "Pricing", line: "Content limits by plan." },
            ]}
          />
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}
