import { LEGAL_CONTACT_LINE, LEGAL_IDENTITY } from "../identity";
import { legalDoc, section, sectionWithLinks } from "../helpers";
import type { LegalDocumentDraft } from "../types";

const { productName, operatorName, contactEmail, lastUpdatedDisplay } = LEGAL_IDENTITY;

export const COMMERCE_DOCUMENTS: LegalDocumentDraft[] = [
  legalDoc({
    slug: "cookies",
    title: "Cookie Policy",
    summary: `Cookies and similar technologies used by ${productName}, including necessary cookies and optional analytics or media.`,
    audience: "public",
    kind: "disclosure",
    draftId: "cookies-2026-12-22",
    sections: [
      section("scope", "What this policy covers", [
        `This Cookie Policy describes cookies and browser storage used by ${productName}. Last updated: ${lastUpdatedDisplay}.`,
        "It does not invent advertising cookies. No advertising cookie, Meta Pixel, Google tag, Hotjar, or Microsoft Clarity integration is present in the application.",
      ]),
      section("necessary", "Necessary cookies and storage", [
        "Necessary technologies are used to sign in, keep a workspace working, complete a join flow, and remember cookie choices.",
      ], [
        "Clerk session cookies, including __session and related Clerk cookies. Names and expiry are set by Clerk.",
        "koinia_consent — stores cookie choices and a pseudonymous consent id for this browser on this host, for 180 days.",
        "fch_active_church_id — remembers the selected church workspace for one year. The server membership record remains authoritative.",
        "fc_join_slug — short-lived join-flow hint, 45 minutes, httpOnly.",
        "fch_active_branch — remembers an active branch hint for one year where that cookie is set.",
        "Hint cookies used by the interface, including firebase_auth and related hint names, lasting 7 days. These hints are not the source of authorization.",
        "localStorage item fch_user — a short-lived profile cache, about 30 minutes.",
      ]),
      section("preferences", "Preference cookies", [
        "NEXT_LOCALE stores the language a visitor selected, for one year. It is set when a language is chosen.",
        "sidebar_state remembers whether the signed-in sidebar is open, for 7 days.",
        "theme-config can store appearance settings.",
        "The language and sidebar cookies are preference technologies. They are stored only after preference cookies are allowed. A language or sidebar choice can still apply for the current visit without saving that cookie.",
      ]),
      section("optional", "Optional analytics and external media", [
        "Vercel Analytics loads only after analytics consent is stored.",
        "If UMAMI_WEBSITE_ID is configured, the Umami script from us.umami.is also loads only after analytics consent.",
        "A church video can embed YouTube or Vimeo. The player does not load until the viewer allows external media or chooses to load that video.",
      ]),
      section("consent", "Consent choices", [
        "The first visit shows a banner with cookie settings, reject, and accept actions. Closing the page, scrolling, or continuing to browse is not treated as consent.",
        "Optional analytics and external-media categories start off. Rejecting optional cookies keeps necessary cookies.",
        "The consent cookie is limited to the host that set it. A choice on one church domain is not a choice on a different domain.",
        "A later change is stored as a new consent event.",
      ]),
      sectionWithLinks(
        "more",
        "More information",
        [LEGAL_CONTACT_LINE],
        [
          { href: "/legal/privacy", label: "Privacy Policy" },
          { href: "/legal/subprocessors", label: "Subprocessors" },
        ]
      ),
    ],
  }),
  legalDoc({
    slug: "subscriptions",
    title: "Subscription and Billing Policy",
    summary: `Plans, trials, Razorpay subscription billing, renewals, and cancellation for ${productName} software.`,
    audience: "church_customers",
    kind: "contract",
    draftId: "subscriptions-2026-12-22",
    materialChange: true,
    sections: [
      section("separate", "Separate from donations", [
        "This policy covers the fee a church customer pays for FaithSouls software. It does not cover money a donor sends to a church.",
      ]),
      section("plans", "Available plans and prices", [
        "Prices below come from the server-side plan catalog. The browser cannot set the charge amount.",
        "14-day trial: ₹0. Donations are not included on the trial. Shepherd AI is available for the first 10 days of the trial.",
        "Starter regular price: ₹1,499 per month or ₹14,990 per year.",
        "Pro regular price: ₹2,499 per month or ₹24,990 per year.",
        "Promotional prices configured from 7 December 2026 through 31 January 2027, Asia/Kolkata: Starter ₹999 per month or ₹9,990 per year; Pro ₹1,499 per month or ₹14,990 per year. Regular prices apply from 1 February 2027.",
        "Enterprise and Pro+ are not available for purchase.",
        "The price shown at checkout is the price that applies to that subscription.",
      ]),
      section("trial", "Trial", [
        "A newly created church workspace can receive a 14-day trial after the administrator starts it. The trial is not a donation and not a refundable deposit.",
        "When the trial ends, paid features stop unless a paid subscription is active. Existing content remains available to view according to the product’s expired-trial behavior.",
      ]),
      section("activation", "Activation and payment", [
        "Paid activation uses Razorpay subscriptions. The church administrator authorizes the subscription through Razorpay checkout.",
        "FaithSouls does not claim that every Razorpay payment method is supported. Methods are those Razorpay presents.",
        "If payment credentials are not configured, checkout is unavailable.",
        "These documents do not state that live payments have been independently verified.",
      ]),
      section("renewal", "Renewal, failed payment, and expiry", [
        "Renewal follows the Razorpay subscription and the status the application records.",
        "A failed payment can produce a past-due or incomplete state. The product can send a payment-failed notice. It does not promise a further dunning sequence.",
        "A past-due paid subscription can continue to receive paid-plan access while the product treats that status as entitled. Access is not described here as immediately cut off on the first failed payment.",
        "When a trial or subscription no longer grants paid access, paid features stop according to the recorded status.",
      ]),
      section("cancel", "Cancellation", [
        "Cancellation from the billing flow is requested at the end of the current period where that state is stored.",
        "Cancellation does not by itself refund a charge that has already succeeded.",
      ]),
      section("receipts", "Receipts, invoices, and tax", [
        "Billing history shows payment receipts. Those receipts are marked as payment receipts, not tax invoices, while seller tax registration is not configured.",
        "The operating entity’s tax registration has not been confirmed for publication. This policy does not invent a GST treatment.",
      ]),
      sectionWithLinks(
        "contact",
        "Support",
        [
          `Billing questions: ${contactEmail}.`,
          LEGAL_CONTACT_LINE,
        ],
        [
          { href: "/legal/refunds", label: "Refund Policy" },
          { href: "/legal/terms", label: "Terms of Service" },
        ]
      ),
    ],
  }),
  legalDoc({
    slug: "refunds",
    title: "Refund Policy",
    summary: "Subscription refunds are reviewed case by case. Church gifts paid directly to a church are not refunded by FaithSouls.",
    audience: "public",
    kind: "public_policy",
    draftId: "refunds-2026-12-22",
    sections: [
      section("subscriptions", "Subscription payments", [
        "A subscription payment is for access to the selected FaithSouls plan.",
        "Refund requests are reviewed case by case. This policy does not promise a refund window, an automatic refund, or a processing time.",
        "You may ask for a review if a charge was duplicated, continued after a valid cancellation, or did not activate access.",
        `Email ${contactEmail} with the account email and the transaction reference. Do not send card numbers, CVVs, UPI PINs, or OTPs.`,
      ]),
      section("cancellation", "Cancellation", [
        "Cancel through the billing screen, or email support if that screen is unavailable.",
        "Cancellation and a refund of money already paid are separate.",
      ]),
      section("donations", "Donations", [
        "Church gifts paid by UPI or bank transfer go to the church. FaithSouls does not receive those funds and cannot reverse a payment it did not receive.",
        "A platform-public Razorpay donation, where that campaign type is used, is a different flow. Refund handling for that flow has not been approved as an automatic policy. Ask support and identify the campaign.",
      ]),
      section("law", "Consumer rights", [
        "Nothing in this policy removes a right that applicable consumer law does not allow to be waived.",
      ]),
    ],
  }),
  legalDoc({
    slug: "donations",
    title: "Donations Policy",
    summary: "How church giving and platform-public campaigns work, who receives funds, and what FaithSouls does not do.",
    audience: "donors",
    kind: "disclosure",
    draftId: "donations-2026-12-22",
    materialChange: true,
    sections: [
      section("not-gateway", "Current church giving is not a platform settlement service", [
        "Church donation checkout through FaithSouls does not collect church gifts. That checkout path returns an error and tells the donor to use the church’s UPI or bank details.",
        "FaithSouls does not collect church donations and automatically settle them to churches.",
      ]),
      section("church", "Church receiving methods", [
        "A church on a plan that includes donations can publish UPI QR, UPI ID, or bank-transfer instructions. The donor pays that destination directly.",
        "The church must declare that it is authorized to use those receiving details before they are shown. FaithSouls does not independently verify bank or UPI ownership.",
        "Foreign-currency church giving is not enabled.",
      ]),
      section("records", "Donation records and verification", [
        "A donor can submit a record of a direct payment. The record can await verification, then be verified or rejected by the church.",
        "Submission is not proof that money was received. Only a verified record is a verified donation in the product.",
        "A church acknowledgement is not a tax invoice issued by FaithSouls.",
      ]),
      section("platform", "Platform-public campaigns", [
        "A campaign scoped as platform-public can create a Razorpay order. That is a platform payment flow, not the church UPI or bank flow.",
        "This policy does not state that platform-public funds are automatically settled to a church. The merchant account that receives those payments must be confirmed by the operator before any settlement promise is published.",
      ]),
      section("responsibility", "Who is responsible", [
        "For direct church gifts, the church receives the funds, checks receipt, and handles any receipt, refund, or dispute with the donor and the donor’s bank or UPI application.",
        `${operatorName} operates the software that displays the church’s instructions and stores the record. It is not the donor’s bank.`,
        `${productName} is not described here as a registered charity. Donations are not described as tax-deductible. FaithSouls does not claim FCRA approval.`,
      ]),
      sectionWithLinks(
        "contact",
        "Questions",
        [
          "Questions about a missing church gift go first to the church that published the receiving details.",
          LEGAL_CONTACT_LINE,
        ],
        [
          { href: "/legal/refunds", label: "Refund Policy" },
          { href: "/legal/church-agreement", label: "Church Customer Agreement" },
        ]
      ),
    ],
  }),
];
