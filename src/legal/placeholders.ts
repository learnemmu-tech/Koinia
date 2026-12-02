/**
 * Registry facts below come from ZaubaCorp's FUTURE-BLOCK LLP page
 * (https://www.zaubacorp.com/FUTURE-BLOCK-LLP-AAY-6405), which compiles
 * Ministry of Corporate Affairs records. They are not a certified MCA extract.
 * Items still marked unverified were not on that listing.
 */
export const REGISTRY = {
  legalName: "FUTURE-BLOCK LLP",
  tradingName: "Future Block LLP",
  llpin: "AAY-6405",
  status: "Active",
  roc: "Registrar of Companies, Hyderabad",
  incorporated: "17 September 2021",
  address:
    "8-3-167/R/38/16/E, Plot no 37, Rajeev Nagar, Yousufguda, Hyderabad, Telangana, India 500045",
  source: "ZaubaCorp listing of MCA records for LLPIN AAY-6405, reviewed 2 December 2026",
} as const;

export const CONTACTS = {
  supportAndGrievance: "admin@faithsouls.com",
} as const;

export const UNVERIFIED = {
  legalEntity: `${REGISTRY.tradingName} (registered name ${REGISTRY.legalName}, LLPIN ${REGISTRY.llpin}, ${REGISTRY.roc}). Registered office: ${REGISTRY.address}. Source: ${REGISTRY.source}.`,
  address: REGISTRY.address,
  phone: "[UNVERIFIED: telephone number. The ZaubaCorp listing did not provide a phone number.]",
  legalEmail: CONTACTS.supportAndGrievance,
  grievanceOfficer:
    "Grievance contact for these drafts is admin@faithsouls.com. A named grievance officer has not been verified.",
  dpo: "[UNVERIFIED: whether a data protection officer has been appointed.]",
  retention:
    "[UNVERIFIED: retention period. No production retention schedule was found in the application code. These drafts do not claim that deletion removes every backup.]",
  refunds:
    "Refund requests are reviewed case by case. These drafts do not promise a refund window, an automatic refund, or a processing time.",
  governingLaw:
    "These drafts are intended to be governed by the laws of India. The city, courts, and dispute-resolution process are not confirmed.",
  transferMechanism:
    "[UNVERIFIED: international transfer mechanism. Provider regions were not confirmed from production configuration.]",
  children:
    "[UNVERIFIED: minimum age and any parental-consent process. No age-assurance workflow was found in the application.]",
  taxStatus:
    "[UNVERIFIED: tax registration of the operating entity. Billing code states that seller tax registration is not configured and that downloads are payment receipts, not tax invoices.]",
  effectiveDate:
    "[NOT SET: policy effective date. Do not publish these drafts as final until this date is approved.]",
} as const;
