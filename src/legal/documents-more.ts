import { COMMERCE_DOCUMENTS } from "./content/commerce";
import { COMMUNITY_DOCUMENTS } from "./content/community";
import { ORGANIZATION_DOCUMENTS } from "./content/organization";
import { TRUST_DOCUMENTS } from "./content/trust";
import type { LegalDocumentDraft } from "./types";

/** Remaining authored documents. Terms and Privacy live in documents.ts. */
export const MORE_LEGAL_DRAFTS: LegalDocumentDraft[] = [
  ...COMMERCE_DOCUMENTS,
  ...COMMUNITY_DOCUMENTS,
  ...ORGANIZATION_DOCUMENTS,
  ...TRUST_DOCUMENTS,
];
