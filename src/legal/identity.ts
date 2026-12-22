/**
 * Public identity facts used by legal documents.
 * Registered office, LLPIN, telephone, and officer designations are omitted
 * until they are verified against official records and approved for publication.
 */
export const LEGAL_IDENTITY = {
  productName: "FaithSouls",
  operatorName: "Future Block LLP",
  website: "https://www.faithsouls.com",
  contactEmail: "admin@faithsouls.com",
  lastUpdatedDisplay: "22 December 2026",
  lastUpdatedIso: "2026-12-22",
} as const;

export const LEGAL_CONTACT_LINE = `Contact: ${LEGAL_IDENTITY.contactEmail}. Website: ${LEGAL_IDENTITY.website}.`;

export const LEGAL_OPERATOR_LINE = `${LEGAL_IDENTITY.productName} is the software platform. ${LEGAL_IDENTITY.operatorName} is the entity that operates ${LEGAL_IDENTITY.productName}. The product name is not, by itself, a separate contracting party.`;
