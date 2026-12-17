import { cn } from "@/lib/utils";

type SectionTone = "default" | "raised" | "navy" | "white";

export function MarketingSection({
  id,
  className,
  children,
  tone = "default",
  labelledBy,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
  tone?: SectionTone;
  labelledBy?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cn(
        "scroll-mt-20 py-20 sm:py-24 lg:py-28",
        tone === "raised" && "border-y border-border bg-surface-raised",
        tone === "white" && "border-y border-border bg-card",
        tone === "navy" && "bg-foreground text-background",
        className
      )}
    >
      <div className="container">{children}</div>
    </section>
  );
}

export function Eyebrow({
  number,
  children,
  dark = false,
}: {
  number?: string;
  children: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <p
      className={cn(
        "flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em]",
        dark ? "text-primary-subtle" : "text-primary"
      )}
    >
      {number ? <span className="font-heading text-sm tracking-normal">{number}</span> : null}
      <span aria-hidden="true" className={cn("h-px w-8", dark ? "bg-primary-subtle/60" : "bg-primary/50")} />
      <span>{children}</span>
    </p>
  );
}

export function SectionHeading({
  id,
  eyebrow,
  number,
  title,
  description,
  align = "left",
  as: Heading = "h2",
  dark = false,
  size = "default",
}: {
  id?: string;
  eyebrow?: string;
  number?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  align?: "left" | "center";
  as?: "h1" | "h2";
  dark?: boolean;
  size?: "default" | "large";
}) {
  return (
    <div
      className={cn(
        "max-w-3xl space-y-5",
        align === "center" && "mx-auto text-center [&>p:first-child]:justify-center"
      )}
    >
      {eyebrow ? (
        <Eyebrow number={number} dark={dark}>
          {eyebrow}
        </Eyebrow>
      ) : null}
      <Heading
        id={id}
        className={cn(
          "text-balance font-heading tracking-tight",
          size === "large"
            ? "text-4xl leading-[1.05] sm:text-5xl lg:text-6xl"
            : "text-3xl leading-[1.1] sm:text-4xl lg:text-[2.75rem]",
          dark ? "text-background" : "text-foreground"
        )}
      >
        {title}
      </Heading>
      {description ? (
        <p
          className={cn(
            "max-w-2xl text-pretty text-lg leading-relaxed",
            align === "center" && "mx-auto",
            dark ? "text-background/75" : "text-muted-foreground"
          )}
        >
          {description}
        </p>
      ) : null}
    </div>
  );
}

export function PageHero({
  id,
  eyebrow,
  title,
  description,
  children,
}: {
  id: string;
  eyebrow: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="relative overflow-hidden border-b border-border pb-16 pt-16 sm:pb-20 sm:pt-20 lg:pt-24">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[28rem] bg-[radial-gradient(55%_65%_at_50%_0%,hsl(var(--primary-subtle))_0%,transparent_70%)]"
      />
      <div className="container">
        <SectionHeading as="h1" id={id} eyebrow={eyebrow} title={title} description={description} size="large" />
        {children ? <div className="mt-10">{children}</div> : null}
      </div>
    </section>
  );
}

export function ProBadge({ dark = false }: { dark?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        dark
          ? "border-primary-subtle/40 bg-primary/25 text-primary-subtle"
          : "border-primary/30 bg-primary-subtle text-primary"
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      Pro plan
    </span>
  );
}
