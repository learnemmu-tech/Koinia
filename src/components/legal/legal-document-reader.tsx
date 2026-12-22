"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, Search } from "lucide-react";

import { LEGAL_CENTER_PATH } from "@/legal/paths";
import { legalHref, safeLegalReturnTo } from "@/legal/return-to";
import { cn } from "@/lib/utils";

import type { LegalBlock, LegalSection } from "@/legal/types";

type Props = {
  title: string;
  summary: string;
  versionLabel: string | null;
  effectiveOn: string | null;
  updatedOn: string | null;
  authoritativeLanguageNote: string | null;
  sections: LegalSection[];
  related: { href: string; label: string }[];
  /** Page-specific content shown above the document text, such as a request form. */
  lead?: React.ReactNode;
};

const linkClass =
  "rounded-sm underline decoration-border-strong underline-offset-4 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function formatDate(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function sectionText(section: LegalSection): string {
  return section.blocks
    .map((block) => {
      if (block.type === "list") return block.items.join(" ");
      if (block.type === "links") return block.items.map((item) => item.label).join(" ");
      return block.text;
    })
    .join(" ");
}

/** The section currently being read: the last one whose heading passed the header. */
function useActiveSection(ids: string[]): [string, (id: string) => void] {
  const [active, setActive] = useState(ids[0] ?? "");
  const key = ids.join("|");

  useEffect(() => {
    const list = key ? key.split("|") : [];
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = list[0] ?? "";
      for (const id of list) {
        const node = document.getElementById(id);
        if (node && node.getBoundingClientRect().top <= 160) current = id;
      }
      const scroller = document.documentElement;
      if (window.scrollY > 0 && window.innerHeight + window.scrollY >= scroller.scrollHeight - 4) {
        const hash = window.location.hash.slice(1);
        current = list.includes(hash) ? hash : (list[list.length - 1] ?? current);
      }
      setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("hashchange", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("hashchange", schedule);
    };
  }, [key]);

  return [active, setActive];
}

export function LegalDocumentReader(props: Props) {
  const returnTo = safeLegalReturnTo(useSearchParams().get("returnTo"));
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLowerCase();

  // Numbers stay tied to the full document, so search results keep their section numbers.
  const visible = useMemo(
    () =>
      props.sections
        .map((section, index) => ({ section, number: index + 1 }))
        .filter(
          ({ section }) =>
            !normalized ||
            section.title.toLowerCase().includes(normalized) ||
            sectionText(section).toLowerCase().includes(normalized)
        ),
    [normalized, props.sections]
  );
  const [active, setActive] = useActiveSection(visible.map(({ section }) => section.id));
  const contentsRef = useRef<HTMLElement>(null);

  // Long contents lists scroll on their own, so keep the current entry in view.
  useEffect(() => {
    const box = contentsRef.current;
    const link = box?.querySelector<HTMLElement>(".legal-toc-desktop [aria-current]");
    if (!box || !link) return;
    const outer = box.getBoundingClientRect();
    const inner = link.getBoundingClientRect();
    if (inner.top < outer.top) box.scrollTop -= outer.top - inner.top;
    else if (inner.bottom > outer.bottom) box.scrollTop += inner.bottom - outer.bottom;
  }, [active]);

  return (
    <article className="legal-document">
      <header className="border-b border-border pb-8">
        <nav aria-label="Breadcrumb" className="legal-breadcrumb">
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
            <li>
              <Link href="/" className="rounded-sm hover:text-foreground">
                Home
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>
              <Link href={legalHref(LEGAL_CENTER_PATH, returnTo)} className="rounded-sm hover:text-foreground">
                Legal Center
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-foreground">
              {props.title}
            </li>
          </ol>
        </nav>
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-primary">FaithSouls Legal</p>
        <h1 className="mt-3 font-heading text-3xl font-semibold tracking-tight sm:text-[2.5rem] sm:leading-[1.15]">
          {props.title}
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          {props.summary}
        </p>
        <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-muted-foreground">
          {props.updatedOn ? (
            <div className="flex gap-1.5">
              <dt>Last updated</dt>
              <dd className="text-foreground">{formatDate(props.updatedOn)}</dd>
            </div>
          ) : null}
          {props.effectiveOn ? (
            <div className="flex gap-1.5">
              <dt>Effective</dt>
              <dd className="text-foreground">{formatDate(props.effectiveOn)}</dd>
            </div>
          ) : null}
          {props.versionLabel ? (
            <div className="flex gap-1.5">
              <dt>Version</dt>
              <dd className="break-all">{props.versionLabel}</dd>
            </div>
          ) : null}
        </dl>
        {props.authoritativeLanguageNote ? (
          <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground" role="note">
            {props.authoritativeLanguageNote}
          </p>
        ) : null}
      </header>

      <div className="legal-workspace grid items-start gap-8 pt-8 lg:grid-cols-[15rem_minmax(0,44rem)] lg:gap-16 lg:pt-10">
        <aside ref={contentsRef} className="legal-toc min-w-0 lg:sticky lg:top-24 lg:max-h-[calc(100svh-7rem)] lg:overflow-y-auto">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              aria-label="Search this document"
              placeholder="Search this document"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-10 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <p className="sr-only" role="status">
            {normalized ? `${visible.length} matching sections` : ""}
          </p>
          {visible.length > 0 ? (
            <>
              <details className="group mt-3 rounded-lg border border-border bg-card lg:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-4 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  On this page
                  <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="border-t border-border p-2">
                  <Toc items={visible} active={active} onSelect={setActive} />
                </div>
              </details>
              <div className="legal-toc-desktop mt-6 hidden lg:block">
                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  On this page
                </p>
                <Toc items={visible} active={active} onSelect={setActive} />
              </div>
            </>
          ) : null}
        </aside>

        <div className="min-w-0">
          {props.lead}
          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sections match that search.</p>
          ) : null}
          <div className="divide-y divide-border">
            {visible.map(({ section, number }) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-heading`}
                className="scroll-mt-28 py-8 first:pt-0 md:scroll-mt-24"
              >
                <h2
                  id={`${section.id}-heading`}
                  className="flex gap-3 font-heading text-xl font-semibold tracking-tight"
                >
                  <span className="min-w-6 text-primary">{number}.</span>
                  <span>{section.title}</span>
                </h2>
                <div className="mt-4 space-y-4 break-words text-base leading-[1.75] text-foreground/85">
                  {section.blocks.map((block, blockIndex) => (
                    <Block key={blockIndex} block={block} returnTo={returnTo} />
                  ))}
                </div>
              </section>
            ))}
          </div>

          <div className="legal-after mt-4 border-t border-border pt-8">
            {props.related.length > 0 ? (
              <div className="mb-8">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Related policy
                </p>
                <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
                  {props.related.map((item) => (
                    <li key={item.href}>
                      <Link className={linkClass} href={legalHref(item.href, returnTo)}>
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
              <Link
                href={legalHref(LEGAL_CENTER_PATH, returnTo)}
                className="inline-flex items-center gap-1.5 rounded-sm font-medium underline-offset-4 hover:underline"
              >
                <ArrowLeft className="size-4" aria-hidden />
                Back to Legal Center
              </Link>
              <a href="#top" className="rounded-sm text-muted-foreground underline-offset-4 hover:underline">
                Back to top
              </a>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        @media print {
          .legal-center header:not(.legal-document > header), .legal-center footer, .legal-toc,
          .legal-breadcrumb, .legal-back, .legal-after, [data-print-hidden] { display: none !important; }
          .legal-center { background: white !important; }
          .legal-workspace { display: block !important; }
        }
      `}</style>
    </article>
  );
}

function Block({ block, returnTo }: { block: LegalBlock; returnTo: string | null }) {
  if (block.type === "list") {
    return (
      <ul className="list-disc space-y-2 pl-5 marker:text-primary">
        {block.items.map((item) => (
          <li key={item} className="pl-1">
            {item}
          </li>
        ))}
      </ul>
    );
  }
  if (block.type === "note") {
    return (
      <p className="rounded-r-lg border-l-2 border-primary bg-card px-4 py-3 text-sm leading-6" role="note">
        {block.text}
      </p>
    );
  }
  if (block.type === "links") {
    return (
      <ul className="space-y-1.5 text-[15px]">
        {block.items.map((item) => (
          <li key={item.href}>
            <a
              className={linkClass}
              href={item.href.startsWith("/legal") ? legalHref(item.href, returnTo) : item.href}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    );
  }
  return <p>{block.text}</p>;
}

function Toc({
  items,
  active,
  onSelect,
}: {
  items: { section: LegalSection; number: number }[];
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <nav aria-label="Document sections">
      <ol className="text-[13px] leading-5">
        {items.map(({ section, number }) => {
          const current = active === section.id;
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                aria-current={current ? "location" : undefined}
                onClick={(event) => {
                  event.currentTarget.closest("details")?.removeAttribute("open");
                  onSelect(section.id);
                }}
                className={cn(
                  "flex gap-2 border-l-2 py-1.5 pl-3 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  current
                    ? "border-primary font-medium text-foreground"
                    : "border-border text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="min-w-5 tabular-nums">{number}.</span>
                <span>{section.title}</span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
