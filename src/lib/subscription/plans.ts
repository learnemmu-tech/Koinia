import type {
  PlanDefinition,
  PlanId,
  PlanLimits,
  SubscriptionFeatureFlags,
} from "@/types/subscription";

import { SHEPHERD_TRIAL_DAYS, TRIAL_DURATION_DAYS } from "./trial";

const UNLIMITED = null;

function limits(partial: Partial<PlanLimits>): PlanLimits {
  return {
    members: 15,
    songs: 10,
    sermons: 10,
    articles: 10,
    churches: 1,
    admins: 1,
    events: 1,
    donationCampaigns: 0,
    books: 0,
    shorts: 5,
    prayerRequests: 5,
    ...partial,
  };
}

const FREE_FEATURES: SubscriptionFeatureFlags = {
  canCreateSongs: true,
  canCreateSermons: true,
  canCreateArticles: true,
  canCreateEvents: true,
  canCreateDonations: false,
  canUseShepherdAi: true,
  canCreateChurches: false,
  canUseEmailNotifications: false,
  canUseAnalytics: false,
  canUseAdvancedAnalytics: false,
  canCustomizeBranding: false,
  canUseEventRegistration: false,
  canInviteAdmins: false,
  canUseWhiteLabel: false,
  canUseCustomDomain: false,
  canUseApiAccess: false,
  hasPrioritySupport: false,
  hasDedicatedSupport: false,
  hasSla: false,
};

const STARTER_FEATURES: SubscriptionFeatureFlags = {
  ...FREE_FEATURES,
  canCreateDonations: true,
  canUseEmailNotifications: true,
  canUseAnalytics: true,
  canCustomizeBranding: true,
  canInviteAdmins: true,
  hasPrioritySupport: false,
};

const PROFESSIONAL_FEATURES: SubscriptionFeatureFlags = {
  ...STARTER_FEATURES,
  // Multi-church and advanced analytics are coming soon.
  canCreateChurches: false,
  canUseAdvancedAnalytics: false,
  canUseEventRegistration: true,
  canUseCustomDomain: true,
};

const ENTERPRISE_FEATURES: SubscriptionFeatureFlags = {
  ...PROFESSIONAL_FEATURES,
  canUseWhiteLabel: false,
  canUseCustomDomain: false,
  canUseApiAccess: false,
  hasDedicatedSupport: false,
  hasSla: false,
};

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "14-Day Free Trial",
    badgeName: "Trial",
    tagline: "Explore FaithSouls for your church...",
    description:
      "A 14-day trial for a newly created church workspace. Limits apply; donations are not included.",
    monthlyPrice: 0,
    yearlyPrice: 0,
    ctaLabel: "Start 14-day trial",
    limits: limits({
      songs: 5,
      sermons: 5,
      articles: 5,
      shorts: 3,
      books: 3,
      donationCampaigns: 0,
      prayerRequests: 5,
    }),
    features: FREE_FEATURES,
    highlights: [
      "1 Church",
      "Up to 15 members",
      "Limited content access",
      `Shepherd AI for ${SHEPHERD_TRIAL_DAYS} days`,
      "Donations not included",
    ],
  },
  starter: {
    id: "starter",
    name: "Starter",
    tagline: "Small and growing churches",
    description: "For churches ready to scale worship content and engagement.",
    monthlyPrice: 1499,
    yearlyPrice: 14990,
    limits: limits({
      members: 300,
      songs: UNLIMITED,
      sermons: UNLIMITED,
      articles: UNLIMITED,
      events: UNLIMITED,
      donationCampaigns: UNLIMITED,
      books: UNLIMITED,
      shorts: UNLIMITED,
      prayerRequests: UNLIMITED,
      admins: 2,
    }),
    features: STARTER_FEATURES,
    highlights: [
      "1 Church",
      "Up to 300 members",
      "Signature, Heritage, and Parish templates",
      "Unlimited songs, sermons, and articles",
      "Donations, events, and community features",
      "Shepherd AI — limited monthly usage",
    ],
  },
  professional: {
    id: "professional",
    name: "Pro",
    tagline: "Larger congregations",
    description: "For a single church with a larger membership and more admins.",
    monthlyPrice: 2499,
    yearlyPrice: 24990,
    highlighted: true,
    limits: limits({
      members: 1000,
      songs: UNLIMITED,
      sermons: UNLIMITED,
      articles: UNLIMITED,
      churches: 1,
      admins: 5,
      events: UNLIMITED,
      donationCampaigns: UNLIMITED,
      books: UNLIMITED,
      shorts: UNLIMITED,
      prayerRequests: UNLIMITED,
    }),
    features: PROFESSIONAL_FEATURES,
    highlights: [
      "1 Church",
      "Up to 1,000 members",
      "Signature, Heritage, and Parish templates",
      "Unlimited songs, sermons, and articles",
      "Donations, events, and community features",
      "Shepherd AI — higher monthly usage than Starter",
      "Event registration",
      "Custom domain",
      "Up to 5 admin seats",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    tagline: "Large church networks",
    description: "Custom plans for large organizations. Not available for purchase yet.",
    monthlyPrice: null,
    yearlyPrice: null,
    contactSales: true,
    comingSoon: true,
    limits: limits({
      members: UNLIMITED,
      songs: UNLIMITED,
      sermons: UNLIMITED,
      articles: UNLIMITED,
      churches: 1,
      admins: UNLIMITED,
      events: UNLIMITED,
      donationCampaigns: UNLIMITED,
      books: UNLIMITED,
      shorts: UNLIMITED,
      prayerRequests: UNLIMITED,
    }),
    features: ENTERPRISE_FEATURES,
    highlights: [
      "Custom church and member capacity",
      "All Pro+ features",
      "Custom integrations and API access",
      "Dedicated support and SLA",
    ],
  },
};

/** Display-only. Not a stored plan id and not available for checkout. */
export const PRO_PLUS_DISPLAY = {
  id: "pro_plus" as const,
  name: "Pro+",
  tagline: "Multi-church organizations",
  description: "Planned for larger organizations. Not available for purchase yet.",
  monthlyPrice: 3999,
  yearlyPrice: 39990,
  comingSoon: true as const,
  highlighted: false,
  contactSales: false,
  highlights: [
    "Up to 5 churches — coming soon",
    "Higher member capacity — coming soon",
    "All Pro features",
    "Advanced analytics — coming soon",
    "White-label — coming soon",
    "Expanded Shepherd AI allowance — planned",
  ],
};

/** Campaign window (Asia/Kolkata). Inclusive of end date; regular prices from 2027-02-01. */
export const PLAN_PROMOTION = {
  label: "Christmas and New Year",
  start: "2026-12-07",
  end: "2027-01-31",
  regularFrom: "2027-02-01",
  timeZone: "Asia/Kolkata",
  starter: { monthly: 999, yearly: 9990 },
  professional: { monthly: 1499, yearly: 14990 },
} as const;

export function isPlanPromotionActive(now = new Date()): boolean {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: PLAN_PROMOTION.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return day >= PLAN_PROMOTION.start && day <= PLAN_PROMOTION.end;
}

export const PLAN_ORDER: PlanId[] = [
  "free",
  "starter",
  "professional",
  "enterprise",
];

export type PlanComparisonValue = string | boolean;

export type PlanComparisonRow = {
  group: string;
  label: string;
  values: Record<PlanId | "pro_plus", PlanComparisonValue>;
};

export type PlanComparisonGroup = {
  title: string;
  rows: PlanComparisonRow[];
};

const COMING = "Coming soon";
const PLANNED = "Planned";
const INCLUDED = "Included";
const NOT = "Not included";
const NA = "Not available";

function cells(
  free: PlanComparisonValue,
  starter: PlanComparisonValue,
  professional: PlanComparisonValue,
  proPlus: PlanComparisonValue = PLANNED,
  enterprise: PlanComparisonValue = COMING
): Record<PlanId | "pro_plus", PlanComparisonValue> {
  return { free, starter, professional, pro_plus: proPlus, enterprise };
}

export function getPlanComparisonGroups(): PlanComparisonGroup[] {
  const groups: { title: string; items: [string, Record<PlanId | "pro_plus", PlanComparisonValue>][] }[] = [
    {
      title: "Website & Templates",
      items: [
        ["Signature template", cells("Preview", INCLUDED, INCLUDED)],
        ["Heritage template", cells("Preview", INCLUDED, INCLUDED)],
        ["Parish template", cells("Preview", INCLUDED, INCLUDED)],
        ["Church website address", cells(INCLUDED, INCLUDED, INCLUDED)],
        ["Custom domain", cells(NOT, NOT, INCLUDED)],
        ["Custom branding", cells(NOT, INCLUDED, INCLUDED)],
        ["White-label", cells(NOT, NOT, NOT, COMING, COMING)],
      ],
    },
    {
      title: "Content Management",
      items: [
        ["Worship songs", cells("5", "Unlimited", "Unlimited")],
        ["Sermons", cells("5", "Unlimited", "Unlimited")],
        ["Articles", cells("5", "Unlimited", "Unlimited")],
        ["Shorts / videos (external links)", cells("3", "Unlimited", "Unlimited")],
        ["Books / resources", cells("3", "Unlimited", "Unlimited")],
        ["Content management", cells("Limited", INCLUDED, INCLUDED)],
      ],
    },
    {
      title: "Members & Community",
      items: [
        ["Churches", cells("1", "1", "1", "Up to 5 — coming soon", "Custom — coming soon")],
        ["Members", cells("15", "300", "1,000", "Up to 3,000 — coming soon", "Custom — coming soon")],
        ["Admin seats", cells("1", "2", "5", COMING, "Custom — coming soon")],
        ["Prayer requests", cells("5", "Unlimited", "Unlimited")],
        ["Member directory", cells("Limited", INCLUDED, INCLUDED)],
        ["Direct chat", cells(NOT, INCLUDED, INCLUDED)],
        ["Group chat", cells(NOT, INCLUDED, INCLUDED)],
        ["Groups / fellowship", cells("Limited", INCLUDED, INCLUDED)],
      ],
    },
    {
      title: "Events & Registration",
      items: [
        ["Event publishing", cells("1", "Unlimited", "Unlimited")],
        ["Event management", cells("Limited", INCLUDED, INCLUDED)],
        ["Event registration", cells(NOT, NOT, INCLUDED, COMING, COMING)],
        ["Attendee management", cells(NOT, NOT, INCLUDED)],
        ["Registration payments", cells(NOT, NOT, NOT, PLANNED, PLANNED)],
        ["Event reports", cells(NOT, COMING, COMING, PLANNED, PLANNED)],
      ],
    },
    {
      title: "Donations & Giving",
      items: [
        ["Donation campaigns", cells(NOT, INCLUDED, INCLUDED)],
        ["Donation management", cells(NOT, INCLUDED, INCLUDED)],
        ["UPI QR", cells(NOT, INCLUDED, INCLUDED)],
        ["UPI ID", cells(NOT, INCLUDED, INCLUDED)],
        ["Bank transfer details", cells(NOT, INCLUDED, INCLUDED)],
        ["Donation records", cells(NOT, INCLUDED, INCLUDED)],
        ["Basic donation reporting", cells(NOT, "Basic", "Basic", "Future enhancements", "Future enhancements")],
        ["Card donations", cells(NA, NA, NA, NA, NA)],
      ],
    },
    {
      title: "Shepherd AI",
      items: [
        [
          "Shepherd AI",
          cells(
            `${SHEPHERD_TRIAL_DAYS}-day access`,
            "Limited monthly usage",
            "Higher monthly usage than Starter",
            "Expanded allowance — planned",
            COMING
          ),
        ],
      ],
    },
    {
      title: "Analytics & Notifications",
      items: [
        ["Email notifications", cells(NOT, INCLUDED, INCLUDED)],
        ["Basic analytics", cells(NOT, INCLUDED, INCLUDED)],
        ["Advanced analytics", cells(NOT, NOT, COMING, COMING, COMING)],
      ],
    },
    {
      title: "Support & Administration",
      items: [
        ["Standard support", cells("Basic", INCLUDED, INCLUDED)],
        ["Priority support", cells(NOT, NOT, PLANNED, PLANNED, PLANNED)],
        ["Dedicated support", cells(NOT, NOT, NOT, PLANNED, PLANNED)],
        ["SLA", cells(NOT, NOT, NOT, PLANNED, PLANNED)],
        ["API access", cells(NOT, NOT, NOT, COMING, COMING)],
      ],
    },
  ];

  return groups.map((group) => ({
    title: group.title,
    rows: group.items.map(([label, values]) => ({ group: group.title, label, values })),
  }));
}

export function getPlanComparisonRows(): PlanComparisonRow[] {
  return getPlanComparisonGroups().flatMap((group) => group.rows);
}

/** Paid plans an administrator can choose during onboarding. Excludes trial-only, contact-sales, and coming-soon plans. */
export function getPurchasablePlans(): PlanDefinition[] {
  return PLAN_ORDER.map((id) => PLANS[id]).filter(
    (plan) =>
      !plan.comingSoon &&
      !plan.contactSales &&
      plan.monthlyPrice != null &&
      plan.monthlyPrice > 0 &&
      plan.yearlyPrice != null &&
      plan.yearlyPrice > 0
  );
}

export function isPurchasablePlan(planId: string): planId is PlanId {
  return getPurchasablePlans().some((plan) => plan.id === planId);
}

export function getPlan(planId: PlanId): PlanDefinition {
  return PLANS[planId];
}

export function getNextPlan(planId: PlanId): PlanDefinition | null {
  const index = PLAN_ORDER.indexOf(planId);
  if (index < 0 || index >= PLAN_ORDER.length - 1) return null;
  return PLANS[PLAN_ORDER[index + 1]];
}

export const PRICING_TABLE_COLUMNS = [
  "free",
  "starter",
  "professional",
  "pro_plus",
  "enterprise",
] as const;

/** Shared whole-percent annual savings when every plan uses the same rate. */
export function sharedAnnualSavingsPercent(
  plans: Pick<PlanDefinition, "monthlyPrice" | "yearlyPrice">[]
): number | null {
  const rates = plans.map((plan) => {
    if (!plan.monthlyPrice || !plan.yearlyPrice) return null;
    const fullYear = plan.monthlyPrice * 12;
    if (fullYear <= plan.yearlyPrice) return null;
    return Math.round((1 - plan.yearlyPrice / fullYear) * 100);
  });
  const first = rates[0];
  if (first == null || rates.some((rate) => rate !== first)) return null;
  return first;
}

type PricedPlan = Pick<PlanDefinition, "contactSales" | "monthlyPrice" | "yearlyPrice"> & {
  id?: string;
};

export function getRegularPlanAmount(
  plan: PricedPlan,
  interval: "monthly" | "yearly"
): number | null {
  const price = interval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
  return price ?? null;
}

/** Catalog amount shown to visitors. Uses campaign prices while the offer is active. */
export function getActivePlanAmount(
  plan: PricedPlan,
  interval: "monthly" | "yearly"
): number | null {
  const regular = getRegularPlanAmount(plan, interval);
  if (regular == null || regular === 0) return regular;
  if (!isPlanPromotionActive()) return regular;
  if (plan.id === "starter") {
    return interval === "yearly" ? PLAN_PROMOTION.starter.yearly : PLAN_PROMOTION.starter.monthly;
  }
  if (plan.id === "professional") {
    return interval === "yearly" ? PLAN_PROMOTION.professional.yearly : PLAN_PROMOTION.professional.monthly;
  }
  return regular;
}

export function isPromotionalPlanPrice(plan: PricedPlan): boolean {
  return (
    isPlanPromotionActive() && (plan.id === "starter" || plan.id === "professional")
  );
}

export function formatInrAmount(amount: number, interval: "monthly" | "yearly"): string {
  const formatted = amount.toLocaleString("en-IN");
  return interval === "yearly" ? `₹${formatted}/yr` : `₹${formatted}/mo`;
}

export function formatPlanPrice(plan: PricedPlan, interval: "monthly" | "yearly"): string {
  if (plan.contactSales) return "Custom";
  const price = getRegularPlanAmount(plan, interval);
  if (price === null || price === undefined) return "Custom";
  if (price === 0) return `Free for ${TRIAL_DURATION_DAYS} days`;
  return formatInrAmount(price, interval);
}

/** Public pricing and checkout screens. Uses campaign prices while the offer is active. */
export function formatOfferPlanPrice(plan: PricedPlan, interval: "monthly" | "yearly"): string {
  if (plan.contactSales) return "Custom";
  const price = getActivePlanAmount(plan, interval);
  if (price === null || price === undefined) return "Custom";
  if (price === 0) return `Free for ${TRIAL_DURATION_DAYS} days`;
  return formatInrAmount(price, interval);
}

export function formatLimitValue(limit: number | null): string {
  if (limit === null) return "Unlimited";
  return limit.toLocaleString();
}
