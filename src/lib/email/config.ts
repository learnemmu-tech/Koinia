import "server-only";

import { siteConfig } from "@/config/site";
import { resolveAppOrigin } from "@/lib/join-url";

import { resolveReplyToAddress, VERIFIED_EMAIL_DOMAIN } from "./from-address";
import {
  applySenderOverride,
  getEmailIdentities,
  type EmailIdentity,
  type EmailIdentityKey,
} from "./identities";

function getAppUrl(): string {
  return resolveAppOrigin();
}

const identities = getEmailIdentities(VERIFIED_EMAIL_DOMAIN);

function envFromOverride(key: EmailIdentityKey): string | undefined {
  const envKey = {
    notifications: "RESEND_FROM_EMAIL",
    billing: "RESEND_FROM_BILLING",
    security: "RESEND_FROM_SECURITY",
    support: "RESEND_FROM_SUPPORT",
    contact: "RESEND_FROM_CONTACT",
    privacy: "RESEND_FROM_PRIVACY",
    admin: "RESEND_FROM_ADMIN",
  }[key];
  return process.env[envKey]?.trim();
}

export function resolveIdentity(key: EmailIdentityKey): EmailIdentity {
  const override = envFromOverride(key);
  const resolved = applySenderOverride(
    identities[key],
    override,
    VERIFIED_EMAIL_DOMAIN
  );
  if (override && resolved.formatted !== override && resolved.address !== override) {
    console.error(
      `[email] Ignoring ${key} sender override: domain is not ${VERIFIED_EMAIL_DOMAIN}. Using ${resolved.formatted}.`
    );
  }
  return resolved;
}

export const emailConfig = {
  apiKey: process.env.RESEND_API_KEY?.trim(),
  from: resolveIdentity("notifications").formatted,
  replyTo: resolveReplyToAddress(
    process.env.RESEND_REPLY_TO,
    identities.support.address
  ),
  adminEmail:
    process.env.ADMIN_NOTIFICATION_EMAIL?.trim() ||
    process.env.SUPER_ADMIN_EMAIL?.trim() ||
    identities.admin.address,
  appUrl: getAppUrl(),
  appName: process.env.EMAIL_BRAND_NAME?.trim() || "FaithSouls",
  productName: siteConfig.name,
  logoUrl: `${getAppUrl()}/images/logo.png`,
  privacyUrl: `${getAppUrl()}/legal/privacy`,
  contactEmail: identities.support.address,
  sendingDomain: VERIFIED_EMAIL_DOMAIN,
} as const;

export function isEmailConfigured(): boolean {
  return Boolean(emailConfig.apiKey);
}
