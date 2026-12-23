"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { Analytics } from "@vercel/analytics/react";
import Script from "next/script";

import {
  COOKIE_CONSENT_MAX_AGE,
  COOKIE_CONSENT_NAME,
  type ConsentAction,
  type ConsentChoices,
  type StoredConsent,
  newConsent,
  parseStoredConsent,
} from "@/lib/cookies/consent";
import {
  COOKIE_CONSENT_CHANGE_EVENT,
  clearPreferenceCookies,
  readBrowserConsent,
} from "@/lib/cookies/client-consent";
import { COOKIE_INVENTORY, type CookieCategory } from "@/lib/cookies/registry";
import { LEGAL_PRIVACY_PATH, LEGAL_TERMS_PATH } from "@/legal/paths";
import { cn } from "@/lib/utils";

const OPEN_EVENT = "koinia:open-cookie-settings";
const CHANGE_EVENT = COOKIE_CONSENT_CHANGE_EVENT;

const OFF_CHOICES: ConsentChoices = {
  necessary: true,
  preferences: false,
  analytics: false,
  externalMedia: false,
};

function readStoredConsent(): StoredConsent | null {
  return readBrowserConsent();
}

function writeCookie(consent: StoredConsent) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${COOKIE_CONSENT_NAME}=${encodeURIComponent(JSON.stringify(consent))}; path=/; max-age=${COOKIE_CONSENT_MAX_AGE}; samesite=lax${secure}`;
  localStorage.setItem(COOKIE_CONSENT_NAME, JSON.stringify(consent));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function randomId() {
  return crypto.randomUUID();
}

export function openCookieSettings() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function CookieSettingsButton({ className, label = "Cookie Settings" }: { className?: string; label?: string }) {
  return (
    <button type="button" className={className} onClick={() => openCookieSettings()}>
      {label}
    </button>
  );
}

export function CookieConsent({ umamiWebsiteId }: { umamiWebsiteId?: string }) {
  const [consent, setConsent] = useState<StoredConsent | null>(null);
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [draft, setDraft] = useState<ConsentChoices>(OFF_CHOICES);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const stored = readStoredConsent();
    setConsent(stored);
    if (stored) setDraft(stored.choices);
    if (!stored?.choices.preferences) clearPreferenceCookies();
    setReady(true);
  }, []);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== COOKIE_CONSENT_NAME) return;
      const next = parseStoredConsent(event.newValue);
      setConsent(next);
      if (next) setDraft(next.choices);
    }
    function onOpen() {
      const stored = readStoredConsent();
      setDraft(stored?.choices ?? OFF_CHOICES);
      setSettingsOpen(true);
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    lastFocus.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("button, a")?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeSettings();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
      )].filter((element) => element.offsetParent !== null || element === document.activeElement);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      lastFocus.current?.focus();
    };
  }, [settingsOpen, consent]);

  const persist = useCallback(async (action: ConsentAction, custom?: Partial<ConsentChoices>) => {
    const id = consent?.id ?? randomId();
    const next = newConsent({ id, action, custom });
    writeCookie(next);
    setConsent(next);
    setDraft(next.choices);
    setSettingsOpen(false);
    if (!next.choices.preferences) clearPreferenceCookies();
    if (!next.choices.analytics) {
      document.cookie.split(";").forEach((part) => {
        const name = part.split("=")[0]?.trim() ?? "";
        if (name.toLowerCase().startsWith("umami")) {
          document.cookie = `${name}=; path=/; max-age=0`;
        }
      });
    }
    void fetch("/api/cookies/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        anonymousId: id,
        action,
        preferences: next.choices.preferences,
        analytics: next.choices.analytics,
        externalMedia: next.choices.externalMedia,
        locale: document.documentElement.lang || "en",
        idempotencyKey: randomId(),
      }),
    });
  }, [consent?.id]);

  const analyticsAllowed = Boolean(ready && consent?.choices.analytics);
  const showBanner = ready && !consent && !bannerDismissed;

  function openSettings() {
    setDraft(consent?.choices ?? OFF_CHOICES);
    setSettingsOpen(true);
  }

  function closeSettings() {
    setDraft(consent?.choices ?? OFF_CHOICES);
    setSettingsOpen(false);
    if (!consent) setBannerDismissed(false);
  }

  function closeBanner() {
    setBannerDismissed(true);
  }

  return (
    <>
      {analyticsAllowed ? <Analytics /> : null}
      {analyticsAllowed && umamiWebsiteId ? (
        <Script src="https://us.umami.is/script.js" data-website-id={umamiWebsiteId} strategy="afterInteractive" />
      ) : null}
      {showBanner ? (
        <section
          className="fixed inset-x-3 bottom-3 z-[70] mx-auto w-auto max-w-xl rounded-2xl bg-white p-5 text-[#1C2B3A] shadow-[0_16px_50px_rgba(28,43,58,0.18)] sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[420px]"
          style={{ marginBottom: "env(safe-area-inset-bottom)" }}
          aria-label="Cookie consent"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="min-w-0 font-heading text-lg font-semibold tracking-tight">Cookies on FaithSouls</h2>
            <button
              type="button"
              aria-label="Close cookie banner"
              onClick={closeBanner}
              className="-mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[#1C2B3A] hover:bg-[#F4F1EC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B85F3C]"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <p className="mt-2 text-sm leading-6 text-[#3E4C59]">
            Necessary cookies keep sign-in and security working. Analytics and external media stay off until you allow them.
          </p>
          <p className="mt-3 text-sm">
            <a className="underline underline-offset-2" href="/legal/cookies">Cookie Policy</a>
            <span className="px-2 text-[#8A97A3]">·</span>
            <a className="underline underline-offset-2" href={LEGAL_PRIVACY_PATH}>Privacy Policy</a>
          </p>
          <div className="mt-4 grid gap-2">
            <button type="button" className={primaryButton} onClick={() => void persist("accept_all")}>
              Accept All
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={outlineButton} onClick={() => void persist("reject_optional")}>
                Reject Optional
              </button>
              <button type="button" className={outlineButton} onClick={openSettings}>
                Cookie Preferences
              </button>
            </div>
          </div>
        </section>
      ) : null}
      {settingsOpen ? (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#1C2B3A]/50 p-0 sm:items-center sm:p-6" role="presentation">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="flex h-[100svh] w-full max-w-[560px] flex-col overflow-hidden bg-white text-[#1C2B3A] shadow-2xl sm:h-auto sm:max-h-[min(760px,90vh)] sm:rounded-2xl"
          >
            <header className="shrink-0 border-b border-[#E6E1DA] px-5 py-4 sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <h2 id={titleId} className="min-w-0 font-heading text-2xl font-semibold tracking-tight">
                  Cookie Preferences
                </h2>
                <button
                  type="button"
                  aria-label="Close cookie preferences"
                  onClick={closeSettings}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[#1C2B3A] hover:bg-[#F4F1EC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B85F3C]"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>
              <p className="mt-2 text-sm leading-6 text-[#3E4C59]">
                Choose which optional cookies FaithSouls may use. Necessary cookies stay on because the site needs them to work.
              </p>
              <p className="mt-2 text-sm">
                <a className="underline underline-offset-2" href="/legal/cookies">Cookie Policy</a>
                <span className="px-2 text-[#8A97A3]">·</span>
                <a className="underline underline-offset-2" href={LEGAL_PRIVACY_PATH}>Privacy Policy</a>
                <span className="px-2 text-[#8A97A3]">·</span>
                <a className="underline underline-offset-2" href={LEGAL_TERMS_PATH}>Terms of Service</a>
              </p>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto">
              <CategoryRow
                category="necessary"
                title="Strictly Necessary"
                summary="These cookies keep the website usable, including sign-in, security, and remembering this choice."
                detail="The website cannot provide sign-in or remember your cookie choice without these cookies."
                control={<span className="text-sm font-semibold text-primary">Always Active</span>}
              />
              <CategoryRow
                category="preferences"
                title="Preferences"
                summary="Preference cookies remember choices that change how the website behaves or looks, such as language."
                detail="This switch saves whether FaithSouls may store preference cookies, including the selected language and whether the sidebar is open. Those choices can still apply for the current visit when this category is off."
                control={
                  <ConsentSwitch
                    label="Preferences"
                    checked={draft.preferences}
                    onChange={(value) => setDraft((current) => ({ ...current, preferences: value }))}
                  />
                }
              />
              <CategoryRow
                category="analytics"
                title="Analytics"
                summary="Analytics cookies help us understand how visitors use FaithSouls. They stay off until you allow them."
                detail="Allowing analytics loads Vercel Analytics. If an Umami website id is configured, the Umami script from us.umami.is also loads. Neither script loads before this choice is saved as on."
                control={
                  <ConsentSwitch
                    label="Analytics"
                    checked={draft.analytics}
                    onChange={(value) => setDraft((current) => ({ ...current, analytics: value }))}
                  />
                }
              />
              <CategoryRow
                category="externalMedia"
                title="External Media"
                summary="External media lets church pages load embedded videos from other websites."
                detail="Church videos can embed YouTube or Vimeo. If this category is off, the player stays unloaded until you choose to load that video."
                control={
                  <ConsentSwitch
                    label="External Media"
                    checked={draft.externalMedia}
                    onChange={(value) => setDraft((current) => ({ ...current, externalMedia: value }))}
                  />
                }
              />
            </div>

            <footer className="relative z-10 grid shrink-0 gap-2 border-t border-[#E6E1DA] bg-white px-5 py-4 sm:grid-cols-3 sm:px-6">
              <button type="button" className={outlineButton} onClick={() => void persist("reject_optional")}>
                Reject Optional
              </button>
              <button type="button" className={outlineButton} onClick={() => void persist("save_preferences", draft)}>
                Save My Preferences
              </button>
              <button type="button" className={primaryButton} onClick={() => void persist("accept_all")}>
                Accept All
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </>
  );
}

const primaryButton =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-white hover:bg-[hsl(var(--primary-hover))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

const outlineButton =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-primary bg-white px-4 text-sm font-semibold text-primary hover:bg-primary-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function ConsentSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={`${label}, ${checked ? "on" : "off"}`}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-11 min-w-[4.5rem] items-center justify-end gap-2 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B85F3C]"
    >
      <span className={cn("text-xs font-semibold", checked ? "text-[#B85F3C]" : "text-[#5C6B7A]")}>
        {checked ? "On" : "Off"}
      </span>
      <span
        aria-hidden
        className={cn(
          "relative block h-8 w-[52px] rounded-full text-left transition-colors duration-200",
          checked ? "bg-[#B85F3C] hover:bg-[#A65334]" : "bg-[#C5CDD6] hover:bg-[#B4BEC8]"
        )}
      >
        <span
          className={cn(
            "absolute top-1 size-6 rounded-full bg-white shadow-sm transition-[left] duration-200",
            checked ? "left-6" : "left-1"
          )}
        />
      </span>
    </button>
  );
}

function CategoryRow({
  category,
  title,
  summary,
  detail,
  control,
}: {
  category: CookieCategory;
  title: string;
  summary: string;
  detail: string;
  control: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const items = COOKIE_INVENTORY.filter((item) => item.category === category);

  return (
    <section className="border-b border-[#E6E1DA] px-5 py-4 sm:px-6">
      <div className="flex items-start gap-3">
        <button
          type="button"
          className="mt-0.5 flex min-h-11 min-w-0 flex-1 items-start gap-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronDown
            className={cn("mt-1 size-4 shrink-0 text-[#5C6B7A] transition-transform", open && "rotate-180")}
            aria-hidden
          />
          <span>
            <span className="block text-base font-semibold">{title}</span>
            <span className="mt-1 block text-sm leading-6 text-[#3E4C59]">{summary}</span>
          </span>
        </button>
        <div className="shrink-0 pt-1">{control}</div>
      </div>
      {open ? (
        <div id={detailsId} className="mt-3 space-y-3 pl-6 text-sm leading-6 text-[#3E4C59]">
          <p>{detail}</p>
          {items.length > 0 ? (
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.name}>
                  <span className="font-medium text-[#1C2B3A]">{item.name}</span>
                  <span className="block">{item.provider}. {item.purpose}</span>
                  <span className="block">Duration: {item.duration}.</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function useExternalMediaAllowed(): boolean {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    function sync() {
      setAllowed(Boolean(readStoredConsent()?.choices.externalMedia));
    }
    sync();
    function onStorage(event: StorageEvent) {
      if (event.key !== COOKIE_CONSENT_NAME) return;
      setAllowed(Boolean(parseStoredConsent(event.newValue)?.choices.externalMedia));
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CHANGE_EVENT, sync);
    };
  }, []);
  return allowed;
}
