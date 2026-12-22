/** Canonical platform legal routes. Relative paths only — never an origin. */
export const LEGAL_CENTER_PATH = "/legal";
export const LEGAL_TERMS_PATH = "/legal/terms";
export const LEGAL_PRIVACY_PATH = "/legal/privacy";

export const LEGAL_DOCUMENT_SLUGS = [
  "terms",
  "privacy",
  "cookies",
  "subscriptions",
  "refunds",
  "donations",
  "acceptable-use",
  "community",
  "copyright",
  "church-agreement",
  "dpa",
  "administrator-responsibilities",
  "subprocessors",
  "children",
  "communications",
  "security",
  "retention",
  "privacy-rights",
  "grievances",
] as const;

export type LegalDocumentSlug = (typeof LEGAL_DOCUMENT_SLUGS)[number];

/** Top-level links in the Legal Center header. Everything else is listed on the index. */
export const MEMBER_LEGAL_NAV = [
  { slug: "terms", label: "Terms" },
  { slug: "privacy", label: "Privacy" },
  { slug: "security", label: "Security & Trust" },
] as const;

/** Public legal-center categories. Every slug is reachable without signing in. */
export const LEGAL_CENTER_GROUPS = [
  {
    title: "Platform & Agreements",
    description: "The terms and rules for using FaithSouls.",
    slugs: [
      "terms",
      "church-agreement",
      "administrator-responsibilities",
      "acceptable-use",
      "community",
      "copyright",
    ],
  },
  {
    title: "Privacy & Data Protection",
    description: "How personal information is handled.",
    slugs: ["privacy", "cookies", "privacy-rights", "dpa", "children", "retention", "subprocessors"],
  },
  {
    title: "Payments & Donations",
    description: "Billing, refunds, and giving.",
    slugs: ["subscriptions", "refunds", "donations"],
  },
  {
    title: "Security & Trust",
    description: "Safeguards, messaging, and complaints.",
    slugs: ["security", "communications", "grievances"],
  },
] as const;

export function legalDocumentPath(slug: string): string {
  return `/legal/${slug}`;
}

export function isLegalDocumentSlug(value: string): value is LegalDocumentSlug {
  return (LEGAL_DOCUMENT_SLUGS as readonly string[]).includes(value);
}
