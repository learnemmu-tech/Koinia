export const EMAIL_SENDING_DOMAIN = "faithsouls.com";

export const EMAIL_IDENTITY_KEYS = [
  "notifications",
  "billing",
  "security",
  "support",
  "contact",
  "privacy",
  "admin",
] as const;

export type EmailIdentityKey = (typeof EMAIL_IDENTITY_KEYS)[number];

export type EmailIdentity = {
  key: EmailIdentityKey;
  name: string;
  localPart: string;
  address: string;
  formatted: string;
  replyTo: string;
};

const IDENTITY_NAMES: Record<EmailIdentityKey, string> = {
  notifications: "FaithSouls Notifications",
  billing: "FaithSouls Billing",
  security: "FaithSouls Security",
  support: "FaithSouls Support",
  contact: "FaithSouls Contact",
  privacy: "FaithSouls Privacy",
  admin: "FaithSouls Admin",
};

export const DEFAULT_EMAIL_IDENTITY: EmailIdentityKey = "notifications";

export function emailAddressFor(localPart: string, domain = EMAIL_SENDING_DOMAIN): string {
  return `${localPart}@${domain}`;
}

export function formatEmailFrom(name: string, address: string): string {
  return `${name} <${address}>`;
}

export function getEmailIdentity(
  key: EmailIdentityKey,
  domain = EMAIL_SENDING_DOMAIN
): EmailIdentity {
  const address = emailAddressFor(key, domain);
  return {
    key,
    name: IDENTITY_NAMES[key],
    localPart: key,
    address,
    formatted: formatEmailFrom(IDENTITY_NAMES[key], address),
    replyTo: address,
  };
}

export function getEmailIdentities(
  domain = EMAIL_SENDING_DOMAIN
): Record<EmailIdentityKey, EmailIdentity> {
  return Object.fromEntries(
    EMAIL_IDENTITY_KEYS.map((key) => [key, getEmailIdentity(key, domain)])
  ) as Record<EmailIdentityKey, EmailIdentity>;
}

const TEMPLATE_IDENTITY: Record<string, EmailIdentityKey> = {
  welcome: "notifications",
  organization_created: "notifications",
  church_invitation: "notifications",
  group_invitation: "notifications",
  membership_approved: "notifications",
  event_registration: "notifications",
  event_announcement: "notifications",
  song_published: "notifications",
  sermon_published: "notifications",
  article_published: "notifications",
  short_published: "notifications",
  donation_campaign: "notifications",
  donation_receipt: "notifications",
  prayer_confirmation: "notifications",
  prayer_approved: "notifications",
  trial_lifecycle: "billing",
  subscription_activated: "billing",
  payment_successful: "billing",
  payment_failed: "billing",
  subscription_cancelled: "billing",
  contact_confirmation: "contact",
  contact_inbox: "contact",
  privacy_acknowledgment: "privacy",
  security_alert: "security",
  admin_notification: "admin",
};

export function identityForTemplate(templateId: string | undefined): EmailIdentityKey {
  if (!templateId) return DEFAULT_EMAIL_IDENTITY;
  return TEMPLATE_IDENTITY[templateId] ?? DEFAULT_EMAIL_IDENTITY;
}

/** Env overrides may only send from the verified domain. Foreign domains are ignored. */
export function applySenderOverride(
  identity: EmailIdentity,
  override: string | undefined,
  allowedDomain: string
): EmailIdentity {
  const candidate = override?.trim();
  if (!candidate) return identity;

  const formatted = candidate.includes("<")
    ? candidate
    : `${identity.name} <${candidate}>`;
  const address = (formatted.match(/<([^>]+)>$/)?.[1] ?? formatted).trim();
  const domain = address.split("@")[1]?.toLowerCase();
  if (!domain || domain !== allowedDomain.toLowerCase()) {
    return identity;
  }
  if ((address.match(/@/g) ?? []).length !== 1) {
    return identity;
  }

  return {
    ...identity,
    address,
    formatted,
    replyTo: address,
  };
}

export function resendSenderPayload(identity: EmailIdentity): {
  from: string;
  replyTo: string;
} {
  return { from: identity.formatted, replyTo: identity.replyTo };
}

export function isTransactionalMandatory(templateId: string | undefined): boolean {
  if (!templateId) return true;
  const optional = new Set([
    "song_published",
    "sermon_published",
    "article_published",
    "short_published",
    "event_announcement",
    "donation_campaign",
    "prayer_confirmation",
    "prayer_approved",
  ]);
  return !optional.has(templateId);
}
