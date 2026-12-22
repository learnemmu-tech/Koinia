import { ArrowRight } from "lucide-react";

import { KeepExploring, Note, Photo, PrimaryLink, Ticks } from "@/components/marketing/feature-kit";
import { FinalCta } from "@/components/marketing/home-sections";
import { MarketingSection, SectionHeading } from "@/components/marketing/marketing-section";
import { buildMarketingMetadata } from "@/lib/marketing/metadata";

export const metadata = buildMarketingMetadata({
  title: "Church Member Management, Groups, and Prayer",
  description:
    "Manage members, invitations, groups and ministries, moderated prayer requests, and community chat for your congregation in FaithSouls.",
  path: "/features/church-community",
});

const JOIN_STEPS = [
  { title: "A visitor finds your website", body: "Some pages are public. Member content asks people to sign in." },
  { title: "They sign in and choose Join this church", body: "Signed-in people who are not yet members see an option to join." },
  { title: "They belong to your church", body: "Your team manages them as members, with roles for your church team." },
];

export default function ChurchCommunityPage() {
  return (
    <>
      {/* Hero: wide photo with the headline pulled over its lower edge */}
      <section aria-labelledby="community-title" className="pb-8 pt-10">
        <div className="container">
          <div className="relative">
            <Photo
              src="/templates/heritage/community-shepherd.jpg"
              alt="A pastor with members of the congregation"
              className="h-[22rem] rounded-[26px] sm:h-[30rem]"
              sizes="100vw"
              position="50% 30%"
            />
            <div className="mx-auto -mt-24 w-[min(100%,46rem)] rounded-[20px] border border-border bg-card p-8 shadow-xl sm:-mt-32 sm:p-12 lg:ml-12 lg:mr-auto">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Church Community</p>
              <h1 id="community-title" className="mt-3 text-balance font-heading text-4xl leading-[1.05] tracking-tight text-foreground sm:text-5xl">
                Care for your church family between Sundays.
              </h1>
              <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                Know who belongs, organise people into groups, hold prayer requests with care, and keep conversations going.
              </p>
              <div className="mt-6">
                <PrimaryLink>Start free trial</PrimaryLink>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Joining: stepped diagonal */}
      <MarketingSection labelledBy="join-title">
        <SectionHeading
          id="join-title"
          eyebrow="Becoming a member"
          title="From visitor to member, without a paper form."
          description="People join the church they find on your website. Your team then manages them from the dashboard."
        />
        <ol className="mt-14 grid gap-8 md:grid-cols-3">
          {JOIN_STEPS.map((step, index) => (
            <li key={step.title} style={{ marginTop: `${index * 2.5}rem` }} className="max-md:!mt-0">
              <div className="flex items-center gap-3 text-primary">
                <span className="h-0.5 w-10 bg-primary" aria-hidden="true" />
                <ArrowRight className="size-4" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-heading text-2xl text-foreground">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </MarketingSection>

      {/* Admin vs member: two contrasting panels */}
      <section aria-labelledby="roles-title" className="grid lg:grid-cols-2">
        <div className="bg-foreground px-6 py-16 text-background sm:px-12 lg:px-16 lg:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-subtle">For church administrators</p>
          <h2 id="roles-title" className="mt-3 font-heading text-4xl leading-tight">
            Run the congregation.
          </h2>
          <Ticks
            dark
            className="mt-8"
            items={[
              "Manage members, with roles for your church team",
              "Create groups and ministries and invite people into them",
              "Share a group invite link, or regenerate it so the old one stops working",
              "Review prayer requests before they are shared",
            ]}
          />
        </div>
        <div className="bg-primary-subtle px-6 py-16 sm:px-12 lg:px-16 lg:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">For members</p>
          <h2 className="mt-3 font-heading text-4xl leading-tight text-foreground">Belong, not just browse.</h2>
          <Ticks
            className="mt-8"
            items={[
              "Join your church from its website",
              "Open member-only content once you have joined",
              "Take part in groups you are invited to",
              "Send prayer requests and join the conversation",
            ]}
          />
        </div>
      </section>

      {/* Prayer: photo + moderation states */}
      <MarketingSection labelledBy="prayer-title">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.05fr] lg:items-center">
          <div className="space-y-8 lg:order-2">
            <SectionHeading
              id="prayer-title"
              eyebrow="Prayer requests"
              title="Hold them with care before sharing."
              description="Members submit prayer requests under a category. Your team reviews each one and approves or declines it."
            />
            <p className="flex flex-wrap gap-2" aria-label="Prayer request states">
              {["Pending", "Approved", "Rejected"].map((state) => (
                <span key={state} className="rounded-full border border-border-strong px-4 py-1.5 text-sm font-medium text-foreground">
                  {state}
                </span>
              ))}
            </p>
            <p className="text-sm text-muted-foreground">
              Categories include health, family, guidance, thanksgiving and more.
            </p>
          </div>
          <Photo
            src="/templates/heritage/community-prayer.jpg"
            alt="People praying together"
            className="aspect-[5/4] rounded-[200px_200px_18px_18px] lg:order-1"
          />
        </div>
      </MarketingSection>

      {/* Chat: navy panel */}
      <MarketingSection tone="navy" labelledBy="chat-title">
        <div className="grid gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div className="space-y-8">
            <SectionHeading
              id="chat-title"
              dark
              eyebrow="Community and group chat"
              title="Conversation that stays with your church."
              description="Talk with the whole congregation, or inside a group. Reply to a message, react, edit or delete your own, and report anything that should not be there."
            />
            <Note dark label="Plans">
              Community and group chat are available on paid plans.
            </Note>
          </div>
          <Photo src="/templates/heritage/community-chat.jpg" alt="Church members chatting" className="aspect-[4/3] rounded-[18px]" />
        </div>
      </MarketingSection>

      <MarketingSection labelledBy="explore-title">
        <h2 id="explore-title" className="font-heading text-3xl text-foreground sm:text-4xl">
          Connected to the rest
        </h2>
        <div className="mt-8">
          <KeepExploring
            items={[
              { href: "/features/events", label: "Events", line: "Gatherings your members can attend." },
              { href: "/features/ministry-media", label: "Ministry & Media", line: "Teaching your members return to." },
              { href: "/features/shepherd-ai", label: "Shepherd AI", line: "Support for the people who lead." },
              { href: "/pricing", label: "Pricing", line: "Which plans include chat." },
            ]}
          />
        </div>
      </MarketingSection>

      <FinalCta />
    </>
  );
}
