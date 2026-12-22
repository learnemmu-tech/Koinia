import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { MARKETING_START_TRIAL_URL } from "@/config/marketing";
import { cn } from "@/lib/utils";

/** Browser-style frame. Used around real screenshots or labelled sample recreations. */
export function Frame({
  title,
  caption,
  children,
  className,
}: {
  title: string;
  caption?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <figure className={cn("overflow-hidden rounded-[14px] border border-border bg-card shadow-[0_30px_60px_-30px_hsl(var(--foreground)/0.35)]", className)}>
      <div className="flex items-center gap-3 border-b border-border bg-surface-raised px-4 py-2.5">
        <span aria-hidden="true" className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-border-strong" />
          <span className="size-2.5 rounded-full bg-border-strong" />
          <span className="size-2.5 rounded-full bg-border-strong" />
        </span>
        <span className="truncate text-xs font-medium text-muted-foreground">{title}</span>
      </div>
      <div>{children}</div>
      {caption ? (
        <figcaption className="border-t border-border bg-surface-raised px-4 py-2 text-xs text-muted-foreground">{caption}</figcaption>
      ) : null}
    </figure>
  );
}

/** Photo from the shipped template defaults. */
export function Photo({
  src,
  alt,
  className,
  sizes = "(min-width: 1024px) 40vw, 100vw",
  position,
}: {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  position?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-surface-raised", className)}>
      <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" style={position ? { objectPosition: position } : undefined} />
    </div>
  );
}

export function Ticks({ items, dark = false, className }: { items: readonly string[]; dark?: boolean; className?: string }) {
  return (
    <ul className={cn("space-y-3", className)}>
      {items.map((item) => (
        <li key={item} className={cn("flex gap-3 leading-relaxed", dark ? "text-background/85" : "text-foreground")}>
          <Check className={cn("mt-1 size-4 shrink-0", dark ? "text-primary-subtle" : "text-success")} aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** A plain-spoken limit or plan note. */
export function Note({ label = "Good to know", children, dark = false }: { label?: string; children: React.ReactNode; dark?: boolean }) {
  return (
    <aside className={cn("border-l-4 border-primary py-1 pl-5", dark ? "text-background/80" : "text-muted-foreground")}>
      <p className={cn("text-xs font-semibold uppercase tracking-[0.16em]", dark ? "text-primary-subtle" : "text-primary")}>{label}</p>
      <div className="mt-1.5 text-sm leading-relaxed">{children}</div>
    </aside>
  );
}

/** Large typographic links to sibling pages. */
export function KeepExploring({ items }: { items: { href: string; label: string; line: string }[] }) {
  return (
    <ul className="grid gap-x-12 gap-y-2 sm:grid-cols-2">
      {items.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            className="group flex items-baseline justify-between gap-6 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>
              <span className="block font-heading text-2xl text-foreground transition-colors group-hover:text-primary">{item.label}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{item.line}</span>
            </span>
            <ArrowRight className="size-5 shrink-0 text-primary transition-transform duration-300 group-hover:translate-x-1.5" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PrimaryLink({ href = MARKETING_START_TRIAL_URL, children, dark = false }: { href?: string; children: React.ReactNode; dark?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex h-12 items-center gap-3 rounded-full px-7 text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        dark ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-foreground text-background hover:bg-primary"
      )}
    >
      {children}
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
    </Link>
  );
}

export function GhostLink({ href, children, dark = false }: { href: string; children: React.ReactNode; dark?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-12 items-center rounded-full border px-7 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        dark ? "border-background/30 text-background hover:bg-background/10" : "border-border-strong text-foreground hover:bg-card"
      )}
    >
      {children}
    </Link>
  );
}

export function SampleTag() {
  return (
    <span className="rounded-full bg-primary-subtle px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
      Sample content
    </span>
  );
}
