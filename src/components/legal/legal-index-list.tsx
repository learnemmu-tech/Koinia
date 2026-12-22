"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";

import { legalDocumentPath } from "@/legal/paths";
import { legalHref, safeLegalReturnTo } from "@/legal/return-to";

export function LegalIndexList({
  documents,
}: {
  documents: { slug: string; title: string; summary: string }[];
}) {
  const returnTo = safeLegalReturnTo(useSearchParams().get("returnTo"));
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {documents.map((document) => (
        <li key={document.slug}>
          <Link
            href={legalHref(legalDocumentPath(document.slug), returnTo)}
            className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6"
          >
            <span className="grid flex-1 gap-x-6 gap-y-0.5 sm:grid-cols-[15rem_minmax(0,1fr)] sm:items-baseline">
              <span className="font-medium text-foreground">{document.title}</span>
              <span className="text-sm leading-6 text-muted-foreground">{document.summary}</span>
            </span>
            <ArrowRight
              className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
              aria-hidden
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
