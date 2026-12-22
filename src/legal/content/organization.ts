import { LEGAL_CONTACT_LINE, LEGAL_IDENTITY, LEGAL_OPERATOR_LINE } from "../identity";
import { legalDoc, section, sectionWithLinks } from "../helpers";
import type { LegalDocumentDraft } from "../types";

const { productName, operatorName, contactEmail, lastUpdatedDisplay } = LEGAL_IDENTITY;

export const ORGANIZATION_DOCUMENTS: LegalDocumentDraft[] = [
  legalDoc({
    slug: "church-agreement",
    title: "Church Customer Agreement",
    summary: `Organization terms for a church that creates a ${productName} workspace.`,
    audience: "church_customers",
    kind: "contract",
    draftId: "church-agreement-2026-12-22",
    materialChange: true,
    sections: [
      section("parties", "Parties", [
        LEGAL_OPERATOR_LINE,
        `This agreement is between ${operatorName} and the church customer that creates a workspace. It is not an agreement between FaithSouls and each member.`,
        `Last updated: ${lastUpdatedDisplay}.`,
      ]),
      section("ownership", "Church account ownership", [
        "The person who completes onboarding becomes the organization owner in the product. The organization is created as an independent church workspace in the current release.",
        "FaithSouls does not independently verify the church’s legal status at registration.",
        "Organization ownership transfer is not implemented. Church-group ownership transfer inside a workspace is a different feature and does not transfer the organization account.",
      ]),
      section("admins", "Authorized administrators", [
        "The church must give administrator access only to people authorized to act for it.",
        "Organization administrators can manage billing, invitations, and membership decisions that the product assigns to that role.",
        "If an administrator leaves the church, the church must remove or change that person’s access. FaithSouls does not automatically detect staff departures.",
      ]),
      section("access", "Staff and member access", [
        "Church roles in the product include church administrator, leader, editor, member, and volunteer. Assignable role changes currently include member and church administrator.",
        "Members join by invitation or join link according to the church’s enrollment setting.",
        "The current release does not provide cross-church customer administration.",
      ]),
      section("data", "Organization data and member privacy", [
        "The church is responsible for the congregation information it collects and for using administrator access only for church purposes.",
        "FaithSouls hosts that information to provide the workspace. The Privacy Policy and Data Processing Agreement describe that processing.",
      ]),
      section("content", "Church content and intellectual property", [
        "The church keeps its rights in church content. It must have the rights to publish sermons, songs, images, and other media.",
      ]),
      section("subscription", "Subscription obligations", [
        "The church must pay the plan it selects. Plans, trial, renewal, and cancellation are described in the Subscription and Billing Policy.",
      ]),
      section("suspension", "Suspension and termination", [
        "FaithSouls may suspend an organization that violates the Terms, creates risk, or fails to pay.",
        "The church may stop using the service. Ending a subscription removes paid access according to billing status. It does not instantly erase every record.",
      ]),
      section("export", "Data export and deletion", [
        "A complete self-serve organization export is not implemented. The church may request export or deletion through support or a privacy request. Fulfillment is manual and may be limited by records that must be kept.",
      ]),
      sectionWithLinks(
        "contact",
        "Contact",
        [LEGAL_CONTACT_LINE],
        [
          { href: "/legal/administrator-responsibilities", label: "Church Administrator Responsibilities" },
          { href: "/legal/dpa", label: "Data Processing Agreement" },
          { href: "/legal/subscriptions", label: "Subscriptions & Billing" },
        ]
      ),
    ],
  }),
  legalDoc({
    slug: "dpa",
    title: "Data Processing Agreement",
    summary: "Processing terms for personal information FaithSouls handles so a church can use its workspace.",
    audience: "church_customers",
    kind: "contract",
    draftId: "dpa-2026-12-22",
    materialChange: true,
    sections: [
      section("need", "Whether this agreement is needed", [
        "Churches store member, prayer, donation, and other personal information in FaithSouls. A written processing agreement is appropriate for that hosted processing.",
        "The application does not currently record a separately signed DPA for each customer. Using the workspace does not create a signed counterpart in the product. A church that needs a signed copy should contact support.",
      ]),
      section("roles", "Roles of the parties", [
        `${operatorName} operates ${productName}.`,
        "For congregation information the church enters or collects through its workspace, FaithSouls processes that information to provide the service according to the church’s use of product features and settings.",
        "For account security, platform administration, and software billing, FaithSouls processes information for its own operating purposes.",
        "This DPA does not declare one role for every processing activity.",
      ]),
      section("instructions", "Processing instructions", [
        "The church instructs FaithSouls to host, display, and transmit workspace information as needed to provide the features the church uses, and to apply the church’s membership, content, prayer, and donation settings.",
      ]),
      section("data", "Categories of personal data and data subjects", [
        "Personal data can include identifiers, contact details, membership and role, content, prayer requests, event registration, donation records, and technical logs.",
        "Data subjects can include church administrators, staff, members, invited people, event registrants, donors, and people named in church content.",
      ]),
      section("confidentiality", "Confidentiality", [
        "People who operate FaithSouls may access customer information only to provide, secure, or support the service, or where law requires it.",
      ]),
      section("security", "Security measures", [
        "Measures implemented in the product are described on the Security & Trust page. They include authentication, role checks, tenant-scoped queries, and signed access for stored objects where that path is used.",
        "This DPA does not claim a certification.",
      ]),
      section("subprocessors", "Subprocessors", [
        "The Subprocessors page names providers confirmed in the product. Those providers process information to deliver their service.",
      ]),
      section("requests", "Data-subject requests", [
        "FaithSouls will help a church respond to a request about information held in that church’s workspace, and will not use the request to reveal another church’s information.",
        "A signed-in individual can also submit a privacy request to FaithSouls. Some corrections of church pastoral records require the church to act.",
      ]),
      section("breach", "Personal-data incidents", [
        "FaithSouls will assess a personal-data incident and notify the church and affected individuals when applicable law requires it. This DPA does not invent a notification deadline that has not been confirmed against the law in force.",
      ]),
      section("transfers", "International transfers", [
        "Provider regions have not been confirmed for publication. This DPA does not claim a specific transfer mechanism that has not been verified.",
      ]),
      section("end", "Retention, return, and deletion", [
        "At the end of the service, the church may request export of information the product can provide. Deletion follows the Retention page. Backups are not promised to disappear on the same day.",
      ]),
      section("audit", "Audit and compliance information", [
        "A church may ask for a description of the controls that apply to its workspace. This DPA does not grant an on-site audit right and does not claim an independent audit report.",
      ]),
      sectionWithLinks(
        "contact",
        "Contact",
        [`DPA questions: ${contactEmail}.`, LEGAL_CONTACT_LINE],
        [
          { href: "/legal/privacy", label: "Privacy Policy" },
          { href: "/legal/security", label: "Security & Trust" },
          { href: "/legal/subprocessors", label: "Subprocessors" },
        ]
      ),
    ],
  }),
  legalDoc({
    slug: "administrator-responsibilities",
    title: "Church Administrator Responsibilities",
    summary: "What a church administrator is responsible for inside a FaithSouls workspace.",
    audience: "administrators",
    kind: "appendix",
    draftId: "admin-responsibilities-2026-12-22",
    sections: [
      section("authority", "Act only with authority", [
        "Use administrator tools only for the church that authorized you. Do not export or reuse another congregation’s information.",
      ]),
      section("members", "Members", [
        "Tell members that administrators can see workspace information according to each feature.",
        "Removing a member removes that person from the church. It does not delete their FaithSouls account.",
        "Approval, rejection, and removal of memberships currently require organization-administrator authority.",
      ]),
      section("donations", "Donations", [
        "Publish only receiving details the church is authorized to use. Verify a payment before marking a donation verified. Do not treat a donor submission as proof of payment.",
      ]),
      section("prayer", "Prayer and pastoral information", [
        "Prayer requests may reveal religious belief and private circumstances. An anonymous flag changes the name shown to the community. It is not a promise that administrators cannot see the submission.",
        "Do not publish a request that the person did not share with the community.",
      ]),
      section("leaving", "When administrators leave", [
        "If you leave the church, ask the organization owner to remove your access. The church remains responsible for the workspace.",
      ]),
    ],
  }),
];
