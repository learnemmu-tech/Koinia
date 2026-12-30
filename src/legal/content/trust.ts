import { LEGAL_CONTACT_LINE, LEGAL_IDENTITY, LEGAL_OPERATOR_LINE } from "../identity";
import { legalDoc, section, sectionWithLinks } from "../helpers";
import type { LegalDocumentDraft } from "../types";

const { productName, contactEmail, lastUpdatedDisplay } = LEGAL_IDENTITY;

export const TRUST_DOCUMENTS: LegalDocumentDraft[] = [
  legalDoc({
    slug: "security",
    title: "Security and Trust",
    summary: `Verified security controls in ${productName}, and controls that are not claimed.`,
    audience: "public",
    kind: "disclosure",
    draftId: "security-2026-12-22",
    sections: [
      section("scope", "What this page is", [
        `This page describes controls confirmed in the ${productName} product. Last updated: ${lastUpdatedDisplay}.`,
        "It is not a certification, penetration-test report, or guarantee that an incident cannot occur.",
      ]),
      section("auth", "Authentication and authorization", [
        "Sign-in is provided by Clerk. Application authorization is checked on the server. Platform super-admin status is stored in the application database, not trusted from the browser.",
        "Church and organization queries are scoped so ordinary church screens do not read another church’s rows.",
      ]),
      section("data", "Database and secrets", [
        "Application database access is server-side. Browser code does not receive database credentials.",
        "Secrets are kept in server environment configuration. They are not published in legal documents.",
        "On Vercel, the production deployment sends HSTS headers. Database connections to Neon hosts use TLS with certificate verification in the application connection helper.",
      ]),
      section("payments", "Payments and webhooks", [
        "Razorpay webhooks are accepted only after signature verification. If the webhook secret is missing, the endpoint fails closed.",
        "Subscription webhook events are recorded so a repeated delivery can be recognized. Donation completion is idempotent and re-checks the payment with Razorpay.",
        "FaithSouls does not store full card numbers.",
      ]),
      section("cron", "Scheduled jobs", [
        "Cron endpoints require a shared secret. If the secret is unset, the job does not run.",
      ]),
      section("files", "Files and uploads", [
        "Tracked uploads check file type. SVG and HTML image uploads are rejected.",
        "Presigned upload and download URLs for the stored-object flow expire after 300 seconds. Protected book downloads use a shorter default of 120 seconds.",
        "Public delivery of tracked files is limited to objects allowed by the public-file rules. Some older public media paths can still be read without a stored-object row.",
        "No malware scanner is configured. Uploaded files are not described as malware-free.",
      ]),
      section("other", "Other verified controls", [
        "Selected public endpoints are rate-limited. Rate limiting is not claimed for every API.",
        "Donation bank account numbers are encrypted at the application layer when the donation field key is configured.",
        "User-facing errors are generic. This page does not claim a staffed security operations center.",
      ]),
      section("not-claimed", "What is not claimed", [
        "FaithSouls does not claim SOC 2, ISO 27001, PCI DSS certification, regular independent penetration testing, malware scanning, end-to-end encryption, or independently verified encryption at rest for every datastore.",
        "Backup and disaster-recovery runbooks with tested restore times are not documented in the application. This page does not invent them.",
      ]),
      sectionWithLinks(
        "contact",
        "Report a concern",
        [LEGAL_CONTACT_LINE],
        [
          { href: "/legal/privacy", label: "Privacy Policy" },
          { href: "/legal/subprocessors", label: "Subprocessors" },
        ]
      ),
    ],
  }),
  legalDoc({
    slug: "subprocessors",
    title: "Subprocessors and Third-Party Services",
    summary: "Providers confirmed in the FaithSouls product.",
    audience: "public",
    kind: "disclosure",
    draftId: "subprocessors-2026-12-22",
    sections: [
      section("list", "Confirmed providers", [
        "The following providers are used in application code. This list is not a claim that each provider stores data in a named country.",
      ], [
        "Clerk — authentication.",
        "PostgreSQL, including Neon connection handling where that host is used — application database.",
        "Amazon S3 — file storage.",
        "Razorpay — software subscriptions and platform-public donation orders.",
        "Stripe — alternate donation provider only when that provider is configured.",
        "Resend — transactional email when an API key is configured.",
        "Vercel — hosting, optional analytics after consent, and custom-domain services.",
        "Upstash — rate limiting where configured.",
        "Google Gemini — Shepherd AI when that feature is used.",
        "Umami — optional analytics when configured and consented.",
        "YouTube and Vimeo — external video embeds when loaded.",
      ]),
      section("not-included", "Not donation settlement processors", [
        "UPI applications and banks named by a church are the church’s receiving channel for direct gifts. They are not FaithSouls subprocessors for holding those funds.",
      ]),
    ],
  }),
  legalDoc({
    slug: "retention",
    title: "Data Retention and Deletion",
    summary: "What the product does and does not do when information is removed.",
    audience: "public",
    kind: "disclosure",
    draftId: "retention-2026-12-22",
    sections: [
      section("schedule", "Current retention position", [
        "A complete retention schedule has not been approved. Information is kept while the account or church workspace needs it for the feature.",
        "Financial, acceptance, and security records can be kept while a legal, accounting, or security reason remains.",
        "Connection audit records are purged after 90 days. The original signup IP is kept for the life of the account and is not shown on public profiles or church dashboards. Abandoned incomplete uploads are cleaned after one hour.",
      ]),
      section("events", "Specific events", [
        "An administrator removing a member does not delete the FaithSouls account.",
        "A subscription ending removes paid access according to billing status and does not wipe every member row.",
        "Self-serve account deletion is not implemented. A deletion request is recorded and handled manually.",
        "Manual account deletion includes clearing the original signup IP from the account. The signup security event and connection-audit rows are handled in that same manual procedure when the deletion decision requires the address to be removed.",
        "Backups can remain after a live-row delete. This page does not claim otherwise.",
      ]),
    ],
  }),
  legalDoc({
    slug: "privacy-rights",
    title: "Privacy Rights and Requests",
    summary: "How to ask for access, correction, deletion, export, or a complaint.",
    audience: "all_users",
    kind: "procedure",
    draftId: "privacy-rights-2026-12-22",
    sections: [
      section("how", "Submitting a request", [
        "A signed-in user can submit a request from this page. The request stores the type, a description, and the user id.",
        "Status starts as submitted. Fulfillment is manual. An acknowledgment email is not currently sent by the request form.",
        `You may also write to ${contactEmail}.`,
      ]),
      section("limits", "Limits", [
        "Correction of a church pastoral record may require the church to act.",
        "Deletion may be refused for payment receipts, verified donation records, and acceptance history that must be retained.",
        "Export is a request, not a completed download of every system.",
      ]),
    ],
  }),
  legalDoc({
    slug: "children",
    title: "Children’s Privacy Notice",
    summary: "FaithSouls does not currently operate an age check or parental-consent flow.",
    audience: "public",
    kind: "disclosure",
    draftId: "children-2026-12-22",
    sections: [
      section("status", "Current product behavior", [
        "No age-assurance or parental-consent workflow is implemented. A minimum age has not been approved for publication.",
        "If a church invites a minor into a workspace, the church is responsible for having any authority the law requires.",
        `${productName} does not claim a children’s-consent procedure it does not operate.`,
      ]),
    ],
  }),
  legalDoc({
    slug: "communications",
    title: "Messaging and Communications Policy",
    summary: "How operational email and optional messages are treated.",
    audience: "all_users",
    kind: "disclosure",
    draftId: "communications-2026-12-22",
    sections: [
      section("operational", "Operational messages", [
        "FaithSouls and church workspaces send email for invitations, account events, billing, and features the user or church has turned on.",
        "Email preferences on the user record can turn categories on or off. Those preferences are not the same as accepting the Terms.",
      ]),
      section("optional", "Optional outreach", [
        "Marketing email and WhatsApp consent are optional and are not required to register.",
        "WhatsApp consent is a stored preference. It is not a claim that FaithSouls currently sends WhatsApp messages.",
      ]),
    ],
  }),
  legalDoc({
    slug: "grievances",
    title: "Grievance and Complaint Process",
    summary: "How to raise a complaint about FaithSouls.",
    audience: "public",
    kind: "procedure",
    draftId: "grievances-2026-12-22",
    sections: [
      section("contact", "How to complain", [
        LEGAL_OPERATOR_LINE,
        `Write to ${contactEmail}. Include your name, account email if you have one, the church if relevant, and a description of the complaint.`,
        "A signed-in user may also file a complaint as a privacy request.",
      ]),
      section("officer", "Officer designation", [
        "A named grievance officer, designation, and telephone number have not been approved for publication.",
        "Indian intermediary and e-commerce rules can require a published grievance officer and response timelines. Those designations and clocks are outstanding owner decisions. This page does not invent them.",
      ]),
      section("church", "Church complaints", [
        "Complaints about a church’s own ministry, donation receipt, or membership decision should also be raised with that church. FaithSouls can review platform misuse. It does not become the church.",
      ]),
    ],
  }),
];
