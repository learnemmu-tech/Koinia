/**
 * Display labels for the Legal Center. Presentation only: the legal text, versions,
 * and obligations live in the authored documents and published snapshots.
 */
import type { LegalDocumentSlug } from "./paths";

type LegalPresentation = {
  title: string;
  /** Short line used on the Legal Center index. */
  blurb: string;
  /** Replaces the document summary in the page header and metadata. */
  summary?: string;
  /** At most two closely connected documents. */
  related: LegalDocumentSlug[];
};

export const LEGAL_PRESENTATION: Record<LegalDocumentSlug, LegalPresentation> = {
  terms: {
    title: "Terms of Service",
    blurb: "The terms that govern use of FaithSouls.",
    related: ["privacy", "acceptable-use"],
  },
  "church-agreement": {
    title: "Church Agreement",
    blurb: "Organization terms for a church workspace.",
    related: ["dpa", "administrator-responsibilities"],
  },
  "administrator-responsibilities": {
    title: "Administrator Responsibilities",
    blurb: "What church administrators are accountable for.",
    related: ["church-agreement"],
  },
  "acceptable-use": {
    title: "Acceptable Use",
    blurb: "Rules for accounts, workspaces, and public pages.",
    related: ["community"],
  },
  community: {
    title: "Community Guidelines",
    blurb: "Expected conduct in community and prayer spaces.",
    related: ["acceptable-use"],
  },
  copyright: {
    title: "Intellectual Property",
    blurb: "Content ownership and copyright notices.",
    related: ["terms"],
  },
  privacy: {
    title: "Privacy Policy",
    blurb: "How personal information is collected and used.",
    related: ["privacy-rights", "cookies"],
  },
  cookies: {
    title: "Cookie Policy",
    blurb: "Cookies, analytics, and external media.",
    related: ["privacy"],
  },
  "privacy-rights": {
    title: "Privacy Requests",
    blurb: "Exercise your rights or ask about your data.",
    summary: "Exercise your privacy rights or contact FaithSouls about your personal information.",
    related: ["privacy"],
  },
  dpa: {
    title: "Data Processing Agreement",
    blurb: "Processing terms for church member information.",
    related: ["church-agreement", "subprocessors"],
  },
  children: {
    title: "Children’s Privacy",
    blurb: "Current position on information about minors.",
    related: ["privacy"],
  },
  retention: {
    title: "Data Retention",
    blurb: "What is kept, and what happens on removal.",
    related: ["privacy-rights"],
  },
  subprocessors: {
    title: "Subprocessors",
    blurb: "Third-party providers used by the product.",
    related: ["privacy"],
  },
  subscriptions: {
    title: "Subscriptions & Billing",
    blurb: "Plans, trials, renewals, and cancellation.",
    related: ["refunds"],
  },
  refunds: {
    title: "Refund Policy",
    blurb: "How refund requests are handled.",
    related: ["subscriptions"],
  },
  donations: {
    title: "Donations Policy",
    blurb: "How giving works and who receives funds.",
    related: ["refunds"],
  },
  security: {
    title: "Security & Trust",
    blurb: "Security controls, and what is not claimed.",
    related: ["privacy", "subprocessors"],
  },
  communications: {
    title: "Communications",
    blurb: "Operational email and optional messages.",
    related: ["privacy"],
  },
  grievances: {
    title: "Complaints & Grievances",
    blurb: "How to raise a complaint about FaithSouls.",
    related: ["privacy-rights"],
  },
};
