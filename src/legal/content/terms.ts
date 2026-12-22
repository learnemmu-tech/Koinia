import { LEGAL_CONTACT_LINE, LEGAL_IDENTITY, LEGAL_OPERATOR_LINE } from "../identity";
import { legalDoc, section, sectionWithLinks } from "../helpers";
import type { LegalDocumentDraft } from "../types";

const { productName, operatorName, contactEmail, lastUpdatedDisplay } = LEGAL_IDENTITY;

export const TERMS_DOCUMENT: LegalDocumentDraft = legalDoc({
  slug: "terms",
  title: "Terms of Service",
  summary: `These Terms govern use of ${productName}, the church management and digital ministry platform operated by ${operatorName}.`,
  audience: "all_users",
  kind: "public_policy",
  draftId: "terms-2026-12-22",
  materialChange: true,
  sections: [
    section("introduction", "Introduction and acceptance", [
      `These Terms of Service are the current public terms for ${productName}. They apply to the public website, church websites hosted on ${productName}, signed-in workspaces, and related services that ${operatorName} operates under the ${productName} name.`,
      `By creating an account, creating or joining a church workspace, or otherwise using ${productName}, you agree to these Terms and to the related documents listed in the Legal Center. If you do not agree, do not use the service.`,
      `Last updated: ${lastUpdatedDisplay}. A separately recorded effective date in the publication system is used when a version is published through that system. Until that happens, this page is the current authored text.`,
    ]),
    section("provider", "Identity of the service provider", [
      LEGAL_OPERATOR_LINE,
      `${operatorName} provides the software. ${productName} is not a church, denomination, charity, payment bank, or pastoral counselling service.`,
      `The registered office, company identification number, telephone number, and any formally designated grievance or privacy officer are not published on this page because those details have not been confirmed against official registration records for public release. Questions can be sent to ${contactEmail}.`,
    ]),
    section("service", "Description of FaithSouls", [
      `${productName} is a multi-tenant software service for churches. Depending on the church’s plan and settings, it can provide a church workspace, member accounts, a public church website, sermons and other media, worship songs, articles, events, prayer requests, community features, donation record-keeping, and subscription billing for the software.`,
      "Not every church has every feature. Feature availability depends on the plan, trial state, church settings, and whether a feature is marked as not yet available for purchase.",
      "The current release uses independent church accounts. Cross-church administration for customer organizations is not offered as a live product.",
    ]),
    section("eligibility", "Eligibility and account registration", [
      "You must provide accurate account information and keep it up to date. You must be able to form a binding agreement for yourself, or use the service only with the authority of the person or organization you represent.",
      `${productName} does not currently operate an age check or parental-consent workflow. A minimum age and any parental-consent rule have not been approved for publication. Churches that invite minors remain responsible for any authority the law requires of them.`,
      "Account registration uses Clerk for authentication. The application stores a Clerk user identifier, email address, name, and related profile fields needed to operate the account.",
    ]),
    section("users", "Individual user accounts", [
      "An individual account belongs to the person who registered it. You are responsible for activity under that account.",
      "Creating an account does not by itself make you a member of any church. Membership is a separate relationship with a church workspace.",
      "Removing you from a church does not delete your FaithSouls account. The product does not currently provide a self-serve account-deletion control in settings. Deletion and similar requests are submitted through the privacy-request process.",
    ]),
    section("churches", "Church accounts and organization responsibilities", [
      "Any signed-in person can start church onboarding. The onboarding flow collects church name, country, city, state, and the phone and address fields the form requires. Optional fields such as a logo or website may also be collected.",
      "Church registration is not independently verified by FaithSouls as proof of legal existence, charitable status, tax status, or authority to receive donations. The church is responsible for the information it submits.",
      "A newly created church workspace is activated in the product without a separate platform approval queue. Platform staff may later suspend an organization. Rejection of an application before activation is not a current onboarding step.",
      "The church organization is responsible for its administrators, members, published content, donation receiving details, and organization-level decisions within the permissions the product provides.",
    ]),
    section("admins", "Church administrator responsibilities", [
      "Organization owners and organization administrators manage the church customer account. Church administrators and other staff roles can manage the features their role and plan allow.",
      "Join requests can be reviewed by organization administrators. A church administrator can view pending requests for the assigned church. Approval, rejection, and removal actions currently require organization-administrator authority.",
      "Administrators must use access only for the church that authorized them. They must not use member, prayer, donation, or other workspace information for an unrelated purpose.",
      "The Church Customer Agreement and Church Administrator Responsibilities documents describe these duties in more detail.",
    ]),
    section("members", "Member responsibilities", [
      "A person joins a church through a join link, an invitation, or another membership path the church has enabled. New churches default to approval-required joining. A church may also use open, invite-only, or closed enrollment.",
      "Members must provide accurate information, respect other members, and use church content only as the church and these Terms allow.",
      "The product does not currently provide a self-serve leave-church control. A member who wants to leave should contact the church. An administrator with organization authority can remove a membership.",
    ]),
    section("security", "Authentication and account security", [
      "Sign-in is provided through Clerk. FaithSouls does not store account passwords in its application database.",
      "You must keep your credentials confidential and notify the church or FaithSouls if you believe the account has been misused.",
      "Client-side cookies that remember workspace or interface state are not the source of authorization. Server checks decide access.",
    ]),
    section("plans", "Subscription plans and billing", [
      "Church customers pay for software plans. Subscription fees are separate from any gift a donor sends to a church.",
      "The server-side plan catalog currently lists a 14-day trial, Starter, and Pro. Enterprise and Pro+ are displayed as not available for purchase. Prices are in Indian rupees and are taken from the server catalog, not from a price typed by the browser.",
      "Regular catalog prices are Starter ₹1,499 per month or ₹14,990 per year, and Pro ₹2,499 per month or ₹24,990 per year. A promotional window configured in the product runs from 7 December 2026 through 31 January 2027 in Asia/Kolkata, during which Starter is ₹999 per month or ₹9,990 per year and Pro is ₹1,499 per month or ₹14,990 per year. The price shown at checkout is the price that applies to that subscription.",
      "The Subscription and Billing Policy contains the billing details.",
    ]),
    section("payments", "Payment authorization and processing", [
      "Paid plan checkout uses Razorpay subscriptions. Razorpay’s own terms apply to the payment service. FaithSouls does not store full card numbers.",
      "The product does not claim that every Razorpay payment method is available. Available methods are those Razorpay presents for that checkout.",
      "Whether a particular deployment is using live or test payment credentials is an operational fact. These Terms do not state that live payments have been independently verified.",
    ]),
    section("renewal", "Renewals and cancellation", [
      "Razorpay subscriptions renew according to the subscription Razorpay and the application record.",
      "Cancellation from the billing flow is set to take effect at the end of the current period where that state is stored. Access after cancellation follows the recorded subscription status. These Terms do not add a grace period that the product does not implement.",
      "A failed payment can move the subscription into a past-due or incomplete state. Notices are sent where the product is configured to send them. The product does not promise a specific additional dunning sequence beyond those notices.",
    ]),
    section("refunds", "Refund and billing dispute procedures", [
      "Refund requests are reviewed case by case. These Terms do not promise a refund window, an automatic refund, or a processing time.",
      "Cancellation and a refund of money already paid are separate. Cancellation does not by itself refund a successful charge.",
      `Billing questions can be sent to ${contactEmail} with the account email and transaction reference. Do not send card numbers, CVVs, UPI PINs, or one-time passwords.`,
      "Nothing in these Terms removes a consumer right that applicable law does not allow to be waived.",
    ]),
    section("donations", "Donation-related functionality", [
      "Church donation campaigns in Indian rupees use the church’s own UPI QR, UPI ID, or bank-transfer details. The donor pays the church directly. FaithSouls does not receive, hold, or settle those church donation funds.",
      "Church donation checkout through the platform payment gateway is not available. That checkout path returns an error and directs the donor to the church’s UPI or bank details.",
      "A separate platform-public campaign path can create a Razorpay order. That path is not the church direct-giving model. The Donations Policy explains both paths.",
      `${productName} is not a registered charitable organization by virtue of operating this software. These Terms do not state that a donation is tax-deductible. FaithSouls does not claim FCRA approval.`,
    ]),
    section("ugc", "User-generated content", [
      "You retain the rights you already have in content you submit. You give the church and FaithSouls the permission needed to host, store, display, transmit, and moderate that content for the feature you used.",
      "That permission lasts while the content is stored for the service, including copies kept where retention is required for security, accounting, or legal reasons.",
      "You must have the rights needed to submit the content.",
    ]),
    section("ip", "Copyright and intellectual property", [
      `${productName} software, branding, and platform materials belong to ${operatorName} or its licensors.`,
      "You may not copy, reverse engineer except where law allows, or misuse FaithSouls branding.",
      "Copyright complaints can be sent to the contact address in these Terms. The Intellectual Property and Copyright Policy describes the notice process.",
    ]),
    section("church-content", "Church-owned content and media", [
      "Church logos, websites, sermons, songs, articles, images, and other church materials remain the church’s or the relevant rights holder’s content. FaithSouls does not take ownership of church content merely because it is hosted on the platform.",
      "The church is responsible for the accuracy of content it publishes and for having the rights to upload sermons, worship recordings, and other media.",
    ]),
    section("prohibited", "Prohibited activities", [
      "You must not use FaithSouls to break the law, harass or threaten people, impersonate a church or person, upload malware, attempt unauthorized access, scrape the service without permission, or misuse another person’s information.",
      "Religious belief, worship, and theological opinion are not prohibited merely because they are religious. Illegal content, abuse, fraud, and rights violations remain prohibited.",
    ]),
    section("aup", "Acceptable use", [
      "The Acceptable Use Policy and Community Guidelines apply to every account, church workspace, and public church page.",
    ]),
    section("suspension", "Suspension and termination", [
      "FaithSouls may suspend a user or an organization that violates these Terms, creates a security or legal risk, or fails to pay subscription fees.",
      "A church may remove a member. Platform staff may suspend an organization. Suspension does not mean every related record is deleted immediately.",
      `You may appeal a suspension by writing to ${contactEmail}. FaithSouls will review the appeal. Reinstatement is not guaranteed.`,
    ]),
    section("privacy", "Data handling and privacy", [
      "The Privacy Policy describes personal information processed by FaithSouls. Churches decide many congregation purposes inside their workspace. FaithSouls decides purposes for operating accounts, security, and software billing.",
      "FaithSouls is not described here as a processor for every activity, or as the only party responsible for every activity. The Data Processing Agreement describes processing FaithSouls performs for a church.",
    ]),
    section("third-parties", "Third-party integrations", [
      "The platform uses service providers for authentication, hosting, storage, email, rate limiting, analytics where consented, AI features where invoked, and subscription payments. The Subprocessors page lists providers confirmed in the product.",
      "Churches choose their own banks or UPI applications for direct donations. Those channels are not FaithSouls payment processors for church gifts.",
    ]),
    section("availability", "Service availability and maintenance", [
      "FaithSouls may change, maintain, or suspend features. The service is not warranted to be uninterrupted or error-free.",
      "Plans describe feature availability. Features marked as coming soon or planned are not included merely because they appear in a comparison table.",
    ]),
    section("disclaimers", "Disclaimers and limitations", [
      "FaithSouls provides software. It does not provide pastoral care, medical advice, emergency services, legal advice, tax advice, or a guaranteed spiritual outcome.",
      "Content on a church site is the responsibility of the person or church that published it. Publication does not mean FaithSouls endorses every statement in that content.",
      "Security controls reduce risk. They are not a guarantee that loss cannot occur.",
      "These Terms do not set a monetary liability cap. They do not exclude liability that applicable law does not allow to be excluded, including liability for fraud.",
    ]),
    section("indemnity", "Indemnification", [
      "A church customer is responsible for its congregation’s use of the workspace, for content it publishes, and for the donation receiving details it displays.",
      "If a church or user causes a third-party claim because of unlawful content, missing rights, or misuse of the service, that church or user is responsible for that claim to the extent the law allows.",
      "These Terms do not add a broader indemnity than that operational responsibility. A more detailed indemnity, if required, needs owner and counsel approval.",
    ]),
    section("disputes", "Dispute resolution", [
      `Please first write to ${contactEmail} and describe the issue, the account email, and the outcome you seek.`,
      "These Terms do not create an arbitration agreement. A formal dispute-resolution process beyond contacting support has not been approved for publication.",
    ]),
    section("law", "Governing law and jurisdiction", [
      `${operatorName} operates FaithSouls from India. These Terms are written for that service.`,
      "The exclusive courts and a named city of jurisdiction have not been approved for publication. This page does not invent a forum.",
      "If a mandatory law of another place applies to a particular user, that mandatory law is not waived by this paragraph.",
    ]),
    section("changes", "Changes to the Terms", [
      "FaithSouls may update these Terms. The Legal Center shows the current authored text and the last-updated date.",
      "When a version is published through the publication system and marked as a material change, signed-in users can be asked to accept that version. Typographical corrections need not require re-acceptance.",
    ]),
    sectionWithLinks(
      "contact",
      "Contact details",
      [
        LEGAL_CONTACT_LINE,
        "Use that address for support, legal notices, privacy requests, copyright complaints, and billing questions.",
      ],
      [
        { href: "/legal/privacy", label: "Privacy Policy" },
        { href: "/legal/subscriptions", label: "Subscriptions & Billing" },
        { href: "/legal/donations", label: "Donations Policy" },
        { href: "/legal/church-agreement", label: "Church Customer Agreement" },
        { href: "/legal", label: "Legal Center" },
      ]
    ),
  ],
});
