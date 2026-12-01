import "server-only";

import { EMAIL_SENDING_DOMAIN, formatEmailFrom } from "./identities";

const EMAIL_REGEX = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export const VERIFIED_EMAIL_DOMAIN =
  process.env.EMAIL_SENDING_DOMAIN?.trim().toLowerCase() || EMAIL_SENDING_DOMAIN;

const DEFAULT_FROM = formatEmailFrom(
  "FaithSouls Notifications",
  `notifications@${VERIFIED_EMAIL_DOMAIN}`
);

/**
 * Resend accepts:
 * - email@example.com
 * - Name <email@example.com>
 */
export function isValidResendFromAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;

  const named = trimmed.match(/^([^<]+)<([^>]+)>$/);
  const email = (named ? named[2] : trimmed).trim();

  if ((email.match(/@/g) ?? []).length !== 1) {
    return false;
  }

  return EMAIL_REGEX.test(email);
}

export function resolveResendFromAddress(raw: string | undefined): string {
  const candidate = raw?.trim();

  if (!candidate) {
    return DEFAULT_FROM;
  }

  if (!isValidResendFromAddress(candidate)) {
    console.error(
      "[email] Invalid RESEND_FROM_EMAIL format:",
      JSON.stringify(candidate),
      "— expected email@example.com or Name <email@example.com>.",
      "Using default sender."
    );
    return DEFAULT_FROM;
  }

  const email = candidate.match(/<([^>]+)>$/)?.[1] ?? candidate;
  const domain = email.split("@")[1]?.toLowerCase();
  if (domain !== VERIFIED_EMAIL_DOMAIN) {
    console.error(
      "[email] RESEND_FROM_EMAIL must belong to the configured sending domain:",
      VERIFIED_EMAIL_DOMAIN,
      "Using default sender."
    );
    return DEFAULT_FROM;
  }

  return candidate;
}

export function resolveReplyToAddress(
  raw: string | undefined,
  fallback: string
): string {
  const candidate = raw?.trim() || fallback.trim();
  if (!EMAIL_REGEX.test(candidate)) {
    console.warn("[email] Invalid RESEND_REPLY_TO — using fallback.");
    return fallback;
  }
  return candidate;
}
