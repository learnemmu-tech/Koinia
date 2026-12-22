import { COMMERCE_DOCUMENTS } from "./content/commerce";
import { COMMUNITY_DOCUMENTS } from "./content/community";
import { ORGANIZATION_DOCUMENTS } from "./content/organization";
import { PRIVACY_DOCUMENT } from "./content/privacy";
import { TERMS_DOCUMENT } from "./content/terms";
import { TRUST_DOCUMENTS } from "./content/trust";
import type { LegalDocumentDraft } from "./types";

export const LEGAL_DRAFTS: LegalDocumentDraft[] = [
  TERMS_DOCUMENT,
  PRIVACY_DOCUMENT,
  ...COMMERCE_DOCUMENTS,
  ...COMMUNITY_DOCUMENTS,
  ...ORGANIZATION_DOCUMENTS,
  ...TRUST_DOCUMENTS,
];

export function getLegalDraft(slug: string): LegalDocumentDraft | null {
  return LEGAL_DRAFTS.find((document) => document.slug === slug) ?? null;
}
