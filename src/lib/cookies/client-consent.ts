import { COOKIE_CONSENT_NAME, parseStoredConsent, type StoredConsent } from "@/lib/cookies/consent";

export const COOKIE_CONSENT_CHANGE_EVENT = "koinia:cookie-consent-changed";

const PREFERENCE_COOKIES = ["NEXT_LOCALE", "sidebar_state"] as const;

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  if (!match) return null;
  return decodeURIComponent(match.slice(name.length + 1));
}

export function readBrowserConsent(): StoredConsent | null {
  if (typeof window === "undefined") return null;
  return (
    parseStoredConsent(readCookie(COOKIE_CONSENT_NAME)) ??
    parseStoredConsent(window.localStorage.getItem(COOKIE_CONSENT_NAME))
  );
}

export function preferencesAllowed(): boolean {
  return Boolean(readBrowserConsent()?.choices.preferences);
}

export function clearPreferenceCookies() {
  if (typeof document === "undefined") return;
  for (const name of PREFERENCE_COOKIES) {
    document.cookie = `${name}=; path=/; max-age=0`;
  }
}
