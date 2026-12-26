/** Subscription plan identifiers — stable for future Stripe price mapping. */
export type PlanId = "free" | "starter" | "professional" | "enterprise";

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "incomplete";

export type BillingInterval = "monthly" | "yearly";

/** Usage counters — cached on subscription doc, refreshed server-side. */
export type SubscriptionUsage = {
  members: number;
  songs: number;
  sermons: number;
  articles: number;
  churches: number;
  admins: number;
  events: number;
  donationCampaigns: number;
  books: number;
  shorts: number;
  prayerRequests: number;
};

export type UsageLimitKey = keyof SubscriptionUsage;

/** Plan limits — `null` means unlimited. */
export type PlanLimits = Record<UsageLimitKey, number | null>;

/** Feature flags resolved from plan + optional overrides. */
export type SubscriptionFeatureFlags = {
  canCreateSongs: boolean;
  canCreateSermons: boolean;
  canCreateArticles: boolean;
  canCreateEvents: boolean;
  canCreateDonations: boolean;
  canUseShepherdAi: boolean;
  canCreateChurches: boolean;
  canUseEmailNotifications: boolean;
  canUseAnalytics: boolean;
  canUseAdvancedAnalytics: boolean;
  canCustomizeBranding: boolean;
  canUseEventRegistration: boolean;
  canInviteAdmins: boolean;
  canUseWhiteLabel: boolean;
  canUseCustomDomain: boolean;
  canUseApiAccess: boolean;
  hasPrioritySupport: boolean;
  hasDedicatedSupport: boolean;
  hasSla: boolean;
};

export type FeatureFlagKey = keyof SubscriptionFeatureFlags;

export type ChurchSubscription = {
  id: string;
  /** Organization that owns billing — primary tenant key for subscriptions. */
  organizationId: string;
  /** @deprecated Legacy per-church subscriptions — use organizationId */
  churchId?: string;
  planId: PlanId;
  status: SubscriptionStatus;
  billingInterval?: BillingInterval;
  trialStart?: number;
  trialEnd?: number;
  currentPeriodStart?: number;
  currentPeriodEnd?: number;
  cancelAtPeriodEnd: boolean;
  provider?: string;
  providerStatus?: string;
  razorpaySubscriptionId?: string;
  razorpayPlanId?: string;
  razorpayCustomerId?: string;
  canceledAt?: number;
  /** Optional per-tenant overrides (e.g. enterprise custom deals). */
  featureFlags?: Partial<SubscriptionFeatureFlags>;
  usage?: SubscriptionUsage;
  /** Historical Stripe fields retained for existing data. */
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  createdAt: number;
  updatedAt: number;
};

export type PlanDefinition = {
  id: PlanId;
  name: string;
  /** Compact label for badges when `name` is long. */
  badgeName?: string;
  tagline: string;
  description: string;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  highlighted?: boolean;
  contactSales?: boolean;
  /** Shown on the pricing page. Not a checkout plan. */
  comingSoon?: boolean;
  ctaLabel?: string;
  limits: PlanLimits;
  features: SubscriptionFeatureFlags;
  /** Marketing bullet list for pricing cards */
  highlights: string[];
};

export type TrialPhase = "none" | "active" | "reminder" | "urgent" | "expired";

export type SubscriptionAccess = "paid" | "trial" | "expired";

export type TrialLifecycle = {
  isTrial: boolean;
  phase: TrialPhase;
  access: SubscriptionAccess;
  daysIntoTrial: number | null;
  daysRemaining: number | null;
  shepherdAiAvailable: boolean;
  shepherdDaysRemaining: number | null;
};

export type UsageCheck = {
  key: UsageLimitKey;
  label: string;
  current: number;
  limit: number | null;
  atLimit: boolean;
  percent: number | null;
};

export type CheckoutRecoverySnapshot = {
  state: "none" | "processing" | "reusable" | "needs_attention" | "unverified";
  providerStatus: string | null;
  message: string | null;
};

export type SubscriptionSnapshot = {
  subscription: ChurchSubscription;
  plan: PlanDefinition;
  features: SubscriptionFeatureFlags;
  limits: PlanLimits;
  usage: SubscriptionUsage;
  usageChecks: UsageCheck[];
  trial: TrialLifecycle;
  checkoutRecovery?: CheckoutRecoverySnapshot;
};
