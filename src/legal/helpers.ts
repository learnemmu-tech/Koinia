import type { LegalDocumentDraft, LegalSection } from "./types";

export function section(
  id: string,
  title: string,
  paragraphs: string[],
  list?: string[]
): LegalSection {
  return {
    id,
    title,
    blocks: [
      ...paragraphs.map((text) => ({ type: "p" as const, text })),
      ...(list ? [{ type: "list" as const, items: list }] : []),
    ],
  };
}

export function sectionWithLinks(
  id: string,
  title: string,
  paragraphs: string[],
  links: { href: string; label: string }[],
  list?: string[]
): LegalSection {
  return {
    id,
    title,
    blocks: [
      ...paragraphs.map((text) => ({ type: "p" as const, text })),
      ...(list ? [{ type: "list" as const, items: list }] : []),
      { type: "links" as const, items: links },
    ],
  };
}

export function noteSection(id: string, title: string, text: string): LegalSection {
  return {
    id,
    title,
    blocks: [{ type: "note", text }],
  };
}

export function legalDoc(
  partial: Omit<LegalDocumentDraft, "reviewStatus" | "locale" | "materialChange"> & {
    materialChange?: boolean;
  }
): LegalDocumentDraft {
  return {
    reviewStatus: "pending_legal_review",
    locale: "en",
    materialChange: partial.materialChange ?? false,
    ...partial,
  };
}
