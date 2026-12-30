import { LEGAL_CONTACT_LINE, LEGAL_IDENTITY, LEGAL_OPERATOR_LINE } from "../identity";
import { legalDoc, section, sectionWithLinks } from "../helpers";
import type { LegalDocumentDraft } from "../types";

const { productName, operatorName, contactEmail, lastUpdatedDisplay } = LEGAL_IDENTITY;

export const PRIVACY_DOCUMENT: LegalDocumentDraft = legalDoc({
  slug: "privacy",
  title: "Privacy Policy",
  summary: `How ${productName} collects, uses, shares, and retains personal information for accounts, churches, and related services.`,
  audience: "all_users",
  kind: "public_policy",
  draftId: "privacy-2026-12-22",
  materialChange: true,
  sections: [
    section("who", "Who operates the service", [
      LEGAL_OPERATOR_LINE,
      `This Privacy Policy describes processing in the ${productName} product. Last updated: ${lastUpdatedDisplay}.`,
      `Privacy contact: ${contactEmail}. A Data Protection Officer has not been designated for publication. A named grievance officer has not been designated for publication.`,
    ]),
    section("roles", "FaithSouls, churches, and individuals", [
      `${operatorName} decides why it processes account, authentication, security, support, and software-subscription information in order to operate ${productName}.`,
      "A church decides why it collects congregation information in its workspace, including membership, prayer, events, content, and church donation records. FaithSouls hosts and processes that information so the church can use the product.",
      "Those roles are not identical for every activity. This policy does not label the church as the only responsible party in every case, and it does not label FaithSouls as a processor for every case. The Data Processing Agreement describes processing FaithSouls performs on a church’s instructions.",
    ]),
    section("collect", "Information collected", [
      "The categories below are collected where the relevant feature is used.",
    ], [
      "Account registration: first name, last name, email address, and authentication identifiers. Passwords are handled by Clerk, not stored in the FaithSouls application database.",
      "Profile: name, photo, email notification preferences, and related account settings.",
      "Church organization: church name, location, contact fields, branding, and settings the church enters.",
      "Membership: organization and church roles, membership status, invitations, and join requests.",
      "Events: event details and, where registration is enabled, registrant name and email.",
      "Prayer requests: name, optional email, title, request text, category, anonymity choice, and whether the request is shared with the community.",
      "Donations: donor name, email, phone where collected, amount, method, verification status, and related records. Church bank account numbers are stored with application-level encryption when that configuration is present.",
      "Uploads: file metadata, storage keys, and the uploaded media or documents.",
      "Community and messages: posts, comments, likes, group messages, and similar interactions where those features are used.",
      "Subscriptions: plan, status, Razorpay identifiers, and payment receipt data.",
      "Technical information: IP address and user agent in connection audit records, the original signup IP stored on the account, consent records, and ordinary hosting logs.",
      "Support and legal: privacy requests, cookie choices, and terms-acceptance records when a published version requires acceptance.",
    ]),
    section("why", "Why information is collected and used", [
      "Information is used to create and secure accounts, provide church workspaces, host content, process membership, operate events and prayer features, record donations for the church, bill the church for the software, send operational email, prevent abuse, and respond to support or legal requests.",
      "Optional marketing email and WhatsApp preferences are separate from account creation. WhatsApp consent is a preference record. It is not a claim that a WhatsApp messaging integration is active.",
    ]),
    section("access", "Who can access information", [
      "You can access your own account information through the product screens that provide it.",
      "Church administrators and other roles with the relevant permission can access membership and workspace information for their own church. Ordinary church screens do not read another church’s records.",
      "Platform super administrators can use platform administration tools, including organization, church, member, subscription, content, and legal administration. Those tools exist for operating the platform. This policy does not claim that every staff member can open every private church record.",
      "Service providers listed on the Subprocessors page process information to provide their service.",
    ]),
    section("sharing", "When information is shared", [
      "Information is shared with a church when you join, submit a request, register for an event, or otherwise use that church’s workspace.",
      "Public church pages show information the church chooses to publish.",
      "Payment information needed to complete a Razorpay checkout is processed by Razorpay.",
      "FaithSouls does not sell personal information.",
      "Information may be disclosed if required by law or to protect the service, users, or others.",
    ]),
    section("providers", "Service providers", [
      "Providers confirmed in the product include Clerk, PostgreSQL hosting, Amazon S3, Razorpay, Resend when email is configured, Vercel, Upstash where rate limiting is configured, Google Gemini for Shepherd AI, and optional analytics providers after consent. The Subprocessors page is the current list.",
    ]),
    section("cookies", "Cookies, analytics, and logging", [
      "Cookies and similar technologies are described in the Cookie Policy. Analytics scripts load only after analytics consent is stored.",
      "The original signup IP is stored once when the account is first created and is not overwritten by later sign-ins. If the first trusted observation has no usable address, a later trusted observation may fill the missing signup IP without changing the original capture time. A connection audit can store IP address and user agent when a signed-in profile is synchronized. Connection records are purged after 90 days. Signup IP is visible only to authorized platform security reviewers.",
    ]),
    section("ai", "Shepherd AI", [
      "If a plan allows Shepherd AI and a person uses it, the chat messages, the user’s display name, and a product instruction are sent to Google Gemini so the feature can respond. The feature does not send a full database export.",
    ]),
    section("retention", "How long information is retained", [
      "A complete production retention schedule has not been approved. Until one is approved, information is kept while the account or church workspace needs it for the feature, and financial, acceptance, and security records are kept while a legal, accounting, or security reason remains.",
      "Connection audit records are purged after 90 days. The original signup IP is kept for the life of the account and is included in the signup security event, which is retained with other security records. Abandoned incomplete uploads are cleaned after one hour. Account deletion requests are handled manually; automated erasure of every related security record is not implemented.",
      "Backups, if maintained by infrastructure providers, are not the same as the live database. This policy does not claim that a deletion request erases every backup on the same day.",
    ]),
    section("deletion", "Account deletion", [
      "Settings currently provide sign-out, not a self-serve delete-account action.",
      "A signed-in user can submit a deletion request through the privacy-request form. The request is stored. Fulfillment is manual. Automated deletion of the Clerk account and every related record is not implemented.",
      "Manual fulfillment includes clearing the original signup IP from the account row, and clearing that address from the signup security event and connection-audit rows when the deletion decision requires it. The operator procedure is described in the product security documentation. Deleting the account row removes the stored signup IP because those columns live on the account.",
      "Removing a member from a church ends that membership. It does not delete the person’s FaithSouls account.",
    ]),
    section("rights", "Access, correction, and deletion requests", [
      "A signed-in user can request access, correction, deletion, export, complaint handling, or consent withdrawal from the Privacy Requests page.",
      "The product records the request. It does not yet provide an automated full export of every church-held pastoral record.",
      "Some records, such as payment receipts or verified donation records, may need to be kept where a lawful reason remains.",
    ]),
    section("children", "Children’s information", [
      `${productName} does not currently verify age or collect parental consent. No minimum-age rule has been approved for publication.`,
      "If a church stores information about a minor, the church is responsible for having any authority the law requires. The Children’s Privacy Notice describes the current product behavior.",
    ]),
    section("transfers", "International processing", [
      "Some providers may process information outside India. The production region and transfer mechanism for each provider have not been confirmed for publication. This policy does not claim a specific transfer safeguard that has not been verified.",
      "The primary intended market for this service is India. A public website can be reached from other places. This policy does not claim that the GDPR or every other foreign privacy law applies, and it does not claim GDPR compliance.",
    ]),
    section("security", "Security practices and limitations", [
      "Verified controls include Clerk authentication, server-side authorization, church-scoped queries, signed webhook checks for Razorpay, and upload type checks. The Security & Trust page describes those controls.",
      "The product does not claim SOC 2, ISO 27001, or PCI DSS certification. It does not claim malware scanning. Encryption at rest for the database and object storage has not been independently verified in application code.",
    ]),
    section("law", "Indian privacy law status", [
      "The Digital Personal Data Protection Act, 2023, and the Digital Personal Data Protection Rules, 2025, have a staged commencement. Official notifications dated 13 November 2025 bring some provisions into force immediately, Consent Manager provisions after one year, and the main notice, consent, rights, security, and related duties after eighteen months.",
      "This policy is a transparency notice. It is not a claim that FaithSouls is already certified or fully compliant with every DPDP duty.",
    ]),
    section("updates", "Policy updates", [
      "When this policy changes, the Legal Center shows the updated text and date. Material published changes can require a new acceptance where the publication system records that requirement.",
    ]),
    sectionWithLinks(
      "contact",
      "Privacy contact",
      [LEGAL_CONTACT_LINE, "You may also submit a signed-in privacy request from the Privacy Requests page."],
      [
        { href: "/legal/privacy-rights", label: "Privacy Requests" },
        { href: "/legal/cookies", label: "Cookie Policy" },
        { href: "/legal/retention", label: "Data Retention" },
        { href: "/legal/children", label: "Children’s Privacy" },
        { href: "/legal/subprocessors", label: "Subprocessors" },
      ]
    ),
  ],
});
