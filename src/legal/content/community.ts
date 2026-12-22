import { LEGAL_CONTACT_LINE, LEGAL_IDENTITY } from "../identity";
import { legalDoc, section, sectionWithLinks } from "../helpers";
import type { LegalDocumentDraft } from "../types";

const { productName, contactEmail, lastUpdatedDisplay } = LEGAL_IDENTITY;

export const COMMUNITY_DOCUMENTS: LegalDocumentDraft[] = [
  legalDoc({
    slug: "acceptable-use",
    title: "Acceptable Use Policy",
    summary: `Rules for using ${productName} accounts, church workspaces, and public church pages.`,
    audience: "all_users",
    kind: "public_policy",
    draftId: "acceptable-use-2026-12-22",
    sections: [
      section("purpose", "Purpose", [
        `This policy applies to everyone who uses ${productName}. Last updated: ${lastUpdatedDisplay}.`,
        "FaithSouls is a church platform. Religious belief, worship, prayer, and theological discussion are allowed. This policy does not treat a religious opinion as prohibited content merely because it is religious.",
      ]),
      section("prohibited", "Prohibited conduct", [
        "You must not:",
      ], [
        "Harass, threaten, or abuse another person.",
        "Send spam or unsolicited bulk messages.",
        "Commit fraud or impersonate a person, church, or FaithSouls.",
        "Attempt unauthorized access to accounts, churches, or systems.",
        "Upload malware, or files or links intended to harm others.",
        "Post illegal content.",
        "Misuse a church account or member information.",
        "Misrepresent a church’s identity, charitable status, or donation details.",
        "Use the platform in a way the product does not authorize.",
        "Upload content that infringes copyright or other rights.",
      ]),
      section("accounts", "Church and member accounts", [
        "Church administrators must not use member, prayer, or donation information for an unrelated purpose.",
        "Members must not scrape a church workspace or republish private church material without authority.",
      ]),
      section("enforcement", "Enforcement", [
        "Church administrators may moderate content in their workspace. Platform staff may act on platform content and may suspend accounts or organizations.",
        `Report misuse to ${contactEmail}.`,
      ]),
      sectionWithLinks(
        "related",
        "Related documents",
        [LEGAL_CONTACT_LINE],
        [
          { href: "/legal/community", label: "Community Guidelines" },
          { href: "/legal/copyright", label: "Intellectual Property" },
          { href: "/legal/terms", label: "Terms of Service" },
        ]
      ),
    ],
  }),
  legalDoc({
    slug: "community",
    title: "Community Guidelines",
    summary: "Expected conduct in church community features, comments, messages, and prayer spaces.",
    audience: "all_users",
    kind: "public_policy",
    draftId: "community-2026-12-22",
    sections: [
      section("conduct", "Expected conduct", [
        "Be honest about who you are. Treat other members with respect. Do not share another person’s pastoral, prayer, or donation information without authority.",
        "Do not present an unverified donation as verified.",
        "Prayer requests are not emergency services. If someone is in immediate danger, contact local emergency services.",
      ]),
      section("visibility", "Visibility", [
        "Community messages, group messages, comments, and likes are visible to people who can open that area, subject to the feature’s rules.",
        "A prayer request shared with the community can be seen by that community. A request not shared with the community is still available to church staff who moderate prayer.",
      ]),
      section("moderation", "Moderation and reporting", [
        "Church administrators moderate their workspace. Platform super administrators can moderate platform-scoped content.",
        `Report harmful content to the church and to ${contactEmail}. There is no promised response time.`,
      ]),
      section("appeals", "Suspension and appeals", [
        `If your access is suspended, you may appeal by writing to ${contactEmail}. Reinstatement is not guaranteed.`,
      ]),
    ],
  }),
  legalDoc({
    slug: "copyright",
    title: "Intellectual Property and Copyright Policy",
    summary: "Ownership of FaithSouls materials, church content, and how to report infringement.",
    audience: "public",
    kind: "public_policy",
    draftId: "copyright-2026-12-22",
    sections: [
      section("platform", "FaithSouls materials", [
        "FaithSouls software, branding, and platform materials belong to Future Block LLP or its licensors. You receive only the limited right to use the service under the Terms.",
      ]),
      section("church", "Church and user content", [
        "Church logos, websites, sermons, worship songs, recordings, articles, images, and documents remain the property of the church or the relevant rights holder.",
        "FaithSouls does not take ownership of church content because it is hosted on the platform.",
        "When you upload or publish content, you give the church and FaithSouls the permission needed to host, display, and moderate it for the feature you used.",
      ]),
      section("complaints", "Copyright complaints", [
        `Send a notice to ${contactEmail} with your contact details, the work claimed, the location of the material on FaithSouls, and a statement that you are the rights holder or authorized to act.`,
        "FaithSouls may remove material that appears to infringe rights. Repeat infringement can lead to suspension.",
        "A formal statutory agent designation has not been approved for publication. Notices are received at the support address above.",
      ]),
      section("removal", "Unauthorized uploads and removal requests", [
        "If you uploaded material by mistake, ask the church administrator to remove it, or contact support if you cannot reach the church.",
      ]),
    ],
  }),
];
