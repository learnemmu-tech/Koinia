import { siteConfig } from "@/config/site";
import { buildCreateWorkspaceAuthHref } from "@/lib/auth/auth-paths";
import { CONTACTS } from "@/legal/placeholders";
import { SHEPHERD_TRIAL_DAYS, TRIAL_DURATION_DAYS } from "@/lib/subscription/trial";

export const MARKETING_APP_ORIGIN = siteConfig.url;
export const MARKETING_SIGN_IN_URL = `${MARKETING_APP_ORIGIN}/signin`;
export const MARKETING_START_TRIAL_URL = `${MARKETING_APP_ORIGIN}${buildCreateWorkspaceAuthHref()}`;
export const MARKETING_CONTACT_EMAIL = CONTACTS.supportAndGrievance;

const MARKETING_PAGE_PATHS = new Set(["/", "/features", "/pricing", "/about", "/contact", "/faq"]);

/**
 * Marketing pages render under a root layout without Clerk or app providers,
 * so links that leave the marketing site must do a full page load.
 */
export function isMarketingPageHref(href: string): boolean {
  const path = href.split(/[?#]/)[0] || "/";
  return MARKETING_PAGE_PATHS.has(path);
}

export type MarketingNavLink = { label: string; href: string; description: string };
export type MarketingNavItem =
  | { label: string; href: string; children?: undefined }
  | { label: string; href?: undefined; children: MarketingNavLink[] };

export const MARKETING_NAV: MarketingNavItem[] = [
  {
    label: "Platform",
    children: [
      { label: "Platform overview", href: "/#platform", description: "Website, content, community, activities, and giving." },
      { label: "Website templates", href: "/#templates", description: "Signature, Heritage, and Parish." },
      { label: "How it works", href: "/#how-it-works", description: "From sign-up to a live church website." },
      { label: "Coming soon", href: "/#coming-soon", description: "What we are building next." },
    ],
  },
  {
    label: "Features",
    children: [
      { label: "Church website", href: "/features#website", description: "A public website built from your content." },
      { label: "Ministry content", href: "/features#content", description: "Songs, sermons, articles, videos, and books." },
      { label: "Church community", href: "/features#community", description: "Members, groups, prayer, and chat." },
      { label: "Events", href: "/features#events", description: "Publish events. Registration on Pro." },
      { label: "Online giving", href: "/features#giving", description: "UPI and bank transfer, direct to your church." },
      { label: "Custom domains", href: "/features#domains", description: "Your church's own web address, on Pro." },
      { label: "Shepherd AI", href: "/features#shepherd-ai", description: "An assistant for ministry preparation." },
    ],
  },
  {
    label: "Solutions",
    children: [
      { label: "For pastors", href: "/features#for-pastors", description: "Share teaching and care for your people." },
      { label: "For church administrators", href: "/features#for-administrators", description: "Run members, events, and giving." },
      { label: "For ministry leaders", href: "/features#for-ministry-leaders", description: "Lead groups, worship, and activities." },
    ],
  },
  { label: "Pricing", href: "/pricing" },
  {
    label: "Resources",
    children: [
      { label: "FAQ", href: "/faq", description: "Answers about plans, giving, and setup." },
      { label: "Plan comparison", href: "/pricing#compare", description: "Every plan feature, side by side." },
      { label: "Legal center", href: "/legal", description: "Terms, privacy, and policies." },
      { label: "Terms of Service", href: "/legal/terms", description: "The terms for using FaithSouls." },
      { label: "Privacy Policy", href: "/legal/privacy", description: "How FaithSouls handles your data." },
    ],
  },
  // About and Contact live in the footer (Company column) and remain at /about and /contact.
];

export const MARKETING_SOLUTIONS = [
  {
    id: "for-pastors",
    audience: "For pastors",
    title: "Share your teaching and stay close to your people",
    points: [
      "Publish sermons, articles, and videos to your church website",
      "Receive and moderate prayer requests from your congregation",
      "Prepare messages and Bible studies with Shepherd AI",
    ],
  },
  {
    id: "for-administrators",
    audience: "For church administrators",
    title: "Run the week from one dashboard",
    points: [
      "Manage members and give your team admin roles",
      "Publish events, and on Pro, take registrations",
      "Confirm UPI and bank transfer gifts against payment references",
      "Manage your plan and billing in one place",
    ],
  },
  {
    id: "for-ministry-leaders",
    audience: "For ministry leaders",
    title: "Lead your group and keep it connected",
    points: [
      "Organise groups and ministries",
      "Share worship songs with your team",
      "Keep conversations going in group chat on paid plans",
    ],
  },
] as const;

/**
 * Product screenshot slots. `src` stays null until a genuine capture of a
 * demo workspace (fictitious data only) is added under /public/marketing.
 */
export type ScreenshotSlot = {
  src: string | null;
  alt: string;
  caption: string;
  width: number;
  height: number;
};

export const MARKETING_SCREENSHOTS = {
  dashboard: {
    src: null,
    alt: "FaithSouls church dashboard overview",
    caption: "Church dashboard",
    width: 1600,
    height: 1000,
  },
  content: {
    src: null,
    alt: "FaithSouls content library with songs, sermons, and articles",
    caption: "Content library",
    width: 1600,
    height: 1000,
  },
  members: {
    src: null,
    alt: "FaithSouls member management screen",
    caption: "Members",
    width: 1600,
    height: 1000,
  },
  events: {
    src: null,
    alt: "FaithSouls event management screen",
    caption: "Events",
    width: 1600,
    height: 1000,
  },
  giving: {
    src: null,
    alt: "A church giving page showing UPI and bank transfer options",
    caption: "Church giving page",
    width: 1600,
    height: 1000,
  },
  domains: {
    src: null,
    alt: "FaithSouls custom domain settings with DNS and SSL status",
    caption: "Custom domain settings",
    width: 1600,
    height: 1000,
  },
  shepherd: {
    src: null,
    alt: "Shepherd AI conversation inside FaithSouls",
    caption: "Shepherd AI",
    width: 1600,
    height: 1000,
  },
} satisfies Record<string, ScreenshotSlot>;

export type MarketingFeature = {
  id: string;
  eyebrow: string;
  title: string;
  summary: string;
  description: string;
  /** Who benefits. */
  audience: string;
  /** How it helps the church. */
  outcome: string;
  points: string[];
  screenshot?: keyof typeof MARKETING_SCREENSHOTS;
  pro?: boolean;
  note?: string;
};

export const MARKETING_FEATURES: MarketingFeature[] = [
  {
    id: "website",
    eyebrow: "Church website",
    title: "A church website that builds itself from your content",
    summary: "Choose Signature, Heritage, or Parish and publish.",
    description:
      "Every church gets a public website. Pick a template, add your details, and the pages fill with the sermons, events, ministries, and articles you publish from your dashboard.",
    audience: "Visitors looking for a church, and members checking what's on this week.",
    outcome: "Your church looks established online without hiring a web designer or maintaining a separate site.",
    points: [
      "Three templates: Signature, Heritage, and Parish",
      "Pages for sermons, events, ministries, articles, videos, giving, prayer, and contact",
      "Hosted by FaithSouls on every plan",
    ],
    note: "Every plan includes a church website. Custom domains are a Pro feature.",
  },
  {
    id: "content",
    eyebrow: "Ministry content",
    title: "A home for your sermons, songs, and teaching",
    summary: "Publish songs, sermons, articles, videos, Shorts, and books.",
    description:
      "Publish once from your dashboard and your content appears on your church website for your congregation to find.",
    audience: "Pastors, worship leaders, and the members who want last Sunday's message or this week's songs.",
    outcome: "Teaching and worship stay available all week, in one organised library instead of scattered links.",
    points: [
      "Worship songs and sermons",
      "Articles and Christian resources",
      "Videos and Shorts",
      "Books for your congregation",
    ],
    screenshot: "content",
  },
  {
    id: "community",
    eyebrow: "Members and community",
    title: "Care for your church family between Sundays",
    summary: "Members, groups and ministries, prayer requests, and community chat.",
    description:
      "Bring members into one place, organise groups and ministries, and keep the conversation going.",
    audience: "Church administrators, small-group and ministry leaders, and every member.",
    outcome: "You know who belongs to your church, and people stay connected between Sunday services.",
    points: [
      "Member management with roles for your church team",
      "Groups and ministries",
      "Prayer requests with moderation",
      "Community and group chat on paid plans",
    ],
    screenshot: "members",
  },
  {
    id: "events",
    eyebrow: "Events",
    title: "Plan events and let people register",
    summary: "Publish church events, with registration on the Pro plan.",
    description:
      "Share services, gatherings, and special events on your church website. On the Pro plan, signed-in members can register and receive an email confirmation.",
    audience: "Event organisers, and members planning which gatherings to attend.",
    outcome: "People find events in one place, and on Pro you know who is coming.",
    points: [
      "Publish upcoming and past events",
      "Event registration on the Pro plan",
      "Email confirmation for registrations",
    ],
    screenshot: "events",
    pro: true,
    note: "Event registration is included in the Pro plan. Event publishing is available on every plan, within plan limits.",
  },
  {
    id: "giving",
    eyebrow: "Online giving",
    title: "Receive gifts directly to your church",
    summary: "UPI and bank transfer giving that goes straight to your church.",
    description:
      "Publish giving campaigns on your church website. Donors pay your church directly by UPI or bank transfer, then share their payment reference so your team can confirm each gift.",
    audience: "Church treasurers and administrators, and members who give.",
    outcome: "Giving is clear and simple, and every gift goes straight to the church's own account.",
    points: [
      "UPI QR code, UPI ID, and bank transfer",
      "Donors submit a payment reference for your team to verify",
      "FaithSouls does not receive or hold church donations",
    ],
    screenshot: "giving",
    note: "Giving is included in Starter and Pro. Amounts are in Indian Rupees and UPI is available in India. Card payments to churches are not available yet.",
  },
  {
    id: "domains",
    eyebrow: "Custom domains",
    title: "Use your church's own web address",
    summary: "Connect a domain you own, on the Pro plan.",
    description:
      "Connect a domain your church already owns. FaithSouls shows the DNS records to add and checks DNS and SSL before the domain goes live.",
    audience: "Churches that already own a domain, or want their website under their own name.",
    outcome: "Your website lives at an address your congregation already knows.",
    points: [
      "Step-by-step DNS records in your dashboard",
      "DNS and SSL checks before the domain goes live",
      "Choose a primary domain when you connect more than one",
    ],
    screenshot: "domains",
    pro: true,
    note: "Custom domains are included in the Pro plan. You need a domain you own and access to its DNS settings.",
  },
  {
    id: "shepherd-ai",
    eyebrow: "Shepherd AI",
    title: "An AI assistant for ministry preparation",
    summary: "Help with Scripture, Bible study, and ministry preparation.",
    description:
      "Shepherd AI helps with Scripture, Christian faith, Bible study, ministry preparation, prayer guidance, and questions about using FaithSouls.",
    audience: "Pastors, teachers, and ministry leaders preparing to serve.",
    outcome: "You get a faster start on sermon and study preparation, while your judgement stays in charge.",
    points: [
      "Built into your FaithSouls workspace",
      "Focused on faith and ministry topics",
      "Usage depends on your plan",
    ],
    screenshot: "shepherd",
    note: "Shepherd AI is an AI assistant, not a pastor or spiritual authority. Review its answers before you use them.",
  },
];

export const COMING_SOON = [
  {
    title: "Multi-Church Management",
    description: "Manage several churches or campuses from one organization.",
  },
  {
    title: "Advanced Analytics",
    description: "Deeper insight into engagement across your content and community.",
  },
  {
    title: "White-Label",
    description: "Present the platform entirely under your own church brand.",
  },
  {
    title: "API Access",
    description: "Connect FaithSouls with other tools your church already uses.",
  },
] as const;

export const MARKETING_FAQ = [
  {
    question: "How do I get started with FaithSouls?",
    answer:
      "Create an account, then set up your church and choose a website template. You land in your church dashboard, where you can start publishing content and inviting members.",
  },
  {
    question: "How long is the free trial?",
    answer: `The trial lasts ${TRIAL_DURATION_DAYS} days and you don't need to enter payment details to start it. It includes one church, up to 15 members, and limited content. Shepherd AI is available for the first ${SHEPHERD_TRIAL_DAYS} days. Online giving is not included in the trial.`,
  },
  {
    question: "What happens when the trial ends?",
    answer:
      "Your existing content is preserved and remains available to view. To keep creating and managing your church, choose a paid plan.",
  },
  {
    question: "Does my church get its own website?",
    answer:
      "Yes. Every church gets a public website built from your FaithSouls content. You can choose from the Signature, Heritage, and Parish templates.",
  },
  {
    question: "How many members can we have?",
    answer:
      "The trial allows up to 15 members, Starter up to 300, and Pro up to 1,000.",
  },
  {
    question: "What can we publish?",
    answer:
      "Worship songs, sermons, articles, videos, Shorts, books, events, and prayer requests, all managed from your dashboard and shown on your church website.",
  },
  {
    question: "Can people register for our events?",
    answer:
      "Event registration is included in the Pro plan. Signed-in visitors register with their email address and receive an email confirmation.",
  },
  {
    question: "Can we use our own domain name?",
    answer:
      "Custom domains are included in the Pro plan. You add the DNS records shown in your dashboard, and FaithSouls checks DNS and SSL before the domain goes live.",
  },
  {
    question: "How does online giving work?",
    answer:
      "On Starter and Pro, your church can publish giving campaigns. Donors give directly to your church by UPI QR code, UPI ID, or bank transfer and submit their payment reference. Your church then confirms each gift. FaithSouls does not receive or hold church donations, and card payments to churches are not available yet.",
  },
  {
    question: "How much does FaithSouls cost?",
    answer:
      "Prices are shown in Indian Rupees on our pricing page. Paid plans are billed monthly.",
  },
  {
    question: "How is billing handled?",
    answer:
      "Subscriptions are processed by Razorpay. You can manage your plan from Billing in your church dashboard.",
  },
  {
    question: "What features are coming soon?",
    answer:
      "Multi-church management, advanced analytics, white-label, and API access are planned. They are not available to purchase yet.",
  },
] as const;

const faqAt = (...indexes: number[]) => indexes.map((index) => MARKETING_FAQ[index]);

export const MARKETING_FAQ_GROUPS = [
  { id: "getting-started", title: "Getting started", items: faqAt(0, 1, 2) },
  { id: "website-content", title: "Website and content", items: faqAt(3, 5, 7) },
  { id: "community-events", title: "Community and events", items: faqAt(4, 6) },
  { id: "giving", title: "Giving", items: faqAt(8) },
  { id: "plans-billing", title: "Plans and billing", items: faqAt(9, 10, 11) },
];
