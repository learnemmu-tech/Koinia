import { CalendarDays, Clock, MapPin, Mic2 } from "lucide-react";

import { Frame, KeepExploring, Note, Photo, PrimaryLink, SampleTag, Ticks } from "@/components/marketing/feature-kit";
import { FinalCta } from "@/components/marketing/home-sections";
import { MarketingSection, ProBadge, SectionHeading } from "@/components/marketing/marketing-section";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";

export const metadata = buildMarketingMetadata({
  title: "Church Event Publishing and Registration",
  description:
    "Publish church events, take registrations on the Pro plan, and invite other FaithSouls churches to your gatherings.",
  path: "/features/events",
});

const EVENT_TYPES = ["Sunday Service", "Prayer Meeting", "Youth Fellowship", "Bible Study", "Conference", "Special Event"];

export default function EventsPage() {
  return (
    <>
      {/* Hero: oversized type with a sample event card overlapping */}
      <section aria-labelledby="events-title" className="relative overflow-hidden border-b border-border pb-24 pt-16 sm:pt-24">
        <div className="container grid gap-14 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Events</p>
            <h1 id="events-title" className="mt-4 text-balance font-heading text-6xl leading-[0.95] tracking-tight text-foreground sm:text-7xl lg:text-8xl">
              What&apos;s on.
              <span className="block text-primary">Who&apos;s coming.</span>
            </h1>
            <p className="mt-8 max-w-xl text-lg leading-relaxed text-muted-foreground">
              Publish services, gatherings and special events on your church website. On Pro, members register and receive an email
              confirmation. You can also invite other FaithSouls churches to join you.
            </p>
            <div className="mt-8">
              <PrimaryLink>Start free trial</PrimaryLink>
            </div>
          </div>
          <Frame title="Event page" caption="Sample event. Your own details appear here." className="rotate-1 lg:translate-x-6">
            <Photo src="/templates/parish/defaults/event-1.webp" alt="" className="aspect-[16/8]" sizes="40vw" />
            <div className="space-y-3 p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="rounded-full bg-primary-subtle px-3 py-1 text-xs font-semibold text-primary">Conference</span>
                <SampleTag />
              </div>
              <p className="font-heading text-2xl text-foreground">Community Day</p>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                <li className="flex items-center gap-2"><CalendarDays className="size-4 text-primary" aria-hidden="true" /> Date</li>
                <li className="flex items-center gap-2"><Clock className="size-4 text-primary" aria-hidden="true" /> Time</li>
                <li className="flex items-center gap-2"><MapPin className="size-4 text-primary" aria-hidden="true" /> Location</li>
                <li className="flex items-center gap-2"><Mic2 className="size-4 text-primary" aria-hidden="true" /> Speaker</li>
              </ul>
            </div>
          </Frame>
        </div>
      </section>

      {/* Creating events */}
      <MarketingSection labelledBy="create-title">
        <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
          <SectionHeading
            id="create-title"
            eyebrow="Create and manage"
            title="Everything an event page needs."
            description="Add a title, description, banner image, type, speaker, date, time and location. Keep it as a draft, then publish."
          />
          <div className="space-y-8">
            <p className="flex flex-wrap gap-x-6 gap-y-2 font-heading text-2xl text-foreground sm:text-3xl">
              {EVENT_TYPES.map((type) => (
                <span key={type}>{type}</span>
              ))}
            </p>
            <Note label="Plans">Publishing events is available on every plan, within plan limits.</Note>
          </div>
        </div>
      </MarketingSection>

      {/* Registration: Pro, with limits stated plainly */}
      <MarketingSection tone="raised" labelledBy="registration-title">
        <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
          <div className="space-y-6">
            <ProBadge />
            <SectionHeading
              id="registration-title"
              eyebrow="Registration"
              title="Know who is coming."
              description="With registration enabled, signed-in members register for an event with their email and receive a confirmation."
            />
          </div>
          <Ticks
            items={[
              "Members register from the event on your church website",
              "Each registration sends an email confirmation",
              "Events without registration simply show their details for people to attend",
            ]}
          />
        </div>
      </MarketingSection>

      {/* Church-to-church invitations */}
      <MarketingSection labelledBy="invite-title">
        <SectionHeading
          id="invite-title"
          eyebrow="Inviting other churches"
          title="Your own gathering, or one shared with other churches."
          description="When you create an event you choose who it is for. Inviting other churches is a private, church-to-church invitation. It is not a public listing."
        />
        <div className="mt-14 grid gap-px overflow-hidden rounded-[18px] bg-border md:grid-cols-2">
          <div className="space-y-3 bg-card p-8 sm:p-10">
            <p className="font-heading text-2xl text-foreground">Only our church</p>
            <p className="leading-relaxed text-muted-foreground">
              The event stays on your church website and is visible to your members.
            </p>
          </div>
          <div className="space-y-3 bg-primary-subtle p-8 sm:p-10">
            <p className="font-heading text-2xl text-foreground">Invite other FaithSouls churches</p>
            <p className="leading-relaxed text-foreground/80">
              Other churches on FaithSouls receive an invitation. They must accept before the event appears for them.
            </p>
          </div>
        </div>
        <div className="mt-12 flex flex-wrap items-center gap-4 font-heading text-xl text-foreground">
          <span className="rounded-full border border-border-strong px-5 py-2">Invitation sent</span>
          <span aria-hidden="true" className="h-0.5 w-10 bg-primary" />
          <span className="rounded-full border border-border-strong px-5 py-2">Pending</span>
          <span aria-hidden="true" className="h-0.5 w-10 bg-primary" />
          <span className="rounded-full bg-foreground px-5 py-2 text-background">Accepted</span>
          <span className="text-muted-foreground">or</span>
          <span className="rounded-full border border-border-strong px-5 py-2 text-muted-foreground">Rejected</span>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          The receiving church answers each invitation from its own dashboard notifications and events area.
        </p>
      </MarketingSection>

      <MarketingSection tone="raised" labelledBy="explore-title">
        <h2 id="explore-title" className="font-heading text-3xl text-foreground sm:text-4xl">
          Around your events
        </h2>
        <div className="mt-8">
          <KeepExploring
            items={[
              { href: "/features/church-community", label: "Church Community", line: "The members you invite and notify." },
              { href: "/features/church-websites", label: "Church Websites", line: "Where event pages live." },
              { href: "/pricing", label: "Pricing", line: "Registration is on Pro." },
              { href: "/faq", label: "FAQ", line: "Plans, limits and setup." },
            ]}
          />
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}
