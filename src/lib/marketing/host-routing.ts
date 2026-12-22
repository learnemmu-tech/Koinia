/**
 * Host-aware routing for the public FaithSouls marketing site.
 * Kept free of `@/` imports so middleware and node tests can load it directly.
 */

/** Canonical public origin. Marketing and the signed-in app share this host. */
export const MARKETING_ORIGIN = "https://www.faithsouls.com";
export const MARKETING_APEX_HOST = "faithsouls.com";
export const MARKETING_WWW_HOST = "www.faithsouls.com";
/** Retired application host. Requests are sent to the canonical www origin. */
export const RETIRED_APP_HOST = "app.faithsouls.com";

/**
 * Application origin for links and redirects.
 * The retired app subdomain is never returned, even if an old env value is still set.
 */
export function canonicalAppOrigin(configured: string | undefined = process.env.NEXT_PUBLIC_APP_URL): string {
  const raw = configured?.trim();
  if (!raw) return MARKETING_ORIGIN;
  try {
    const url = new URL(raw);
    if (url.hostname.toLowerCase() === RETIRED_APP_HOST) return MARKETING_ORIGIN;
    return raw.replace(/\/+$/, "");
  } catch {
    return MARKETING_ORIGIN;
  }
}
/** Local stand-in for the apex. Only honoured when NODE_ENV is `development`. */
export const MARKETING_DEV_HOST = "faithsouls.test";

/** Internal App Router prefix. Public marketing URLs never include it. */
export const MARKETING_INTERNAL_PREFIX = "/marketing";

export const MARKETING_PUBLIC_PATHS = [
  "/",
  "/features",
  "/features/ministry-media",
  "/features/church-community",
  "/features/events",
  "/features/online-giving",
  "/features/shepherd-ai",
  "/features/church-websites",
  "/how-it-works",
  "/pricing",
  "/about",
  "/contact",
  "/faq",
] as const;

/** Paths the apex serves as-is instead of redirecting to the application host. */
const APEX_PASSTHROUGH_PREFIXES = ["/api/", "/trpc/", "/_next/", "/c/", "/legal"];
const APEX_PASSTHROUGH_EXACT = new Set(["/robots.txt", "/sitemap.xml", "/manifest.webmanifest"]);
/** Webhooks and Next internals must never be redirected, even on www. */
const WWW_PASSTHROUGH_PREFIXES = ["/api/", "/trpc/", "/_next/"];

/**
 * Marketing paths that the application also serves. On a shared host a
 * signed-in visitor keeps the application page; signed-out visitors see marketing.
 */
const APP_OWNED_PUBLIC_PATHS = new Set(["/", "/pricing", "/about", "/contact"]);

export type MarketingHostDecision =
  | { action: "none" }
  | { action: "rewrite"; pathname: string }
  | { action: "redirect"; location: string };

/**
 * Hosts that serve both the marketing site and the application: the canonical
 * www host, local development, and Vercel deployment URLs.
 */
export function isSharedMarketingHost(
  hostname: string,
  nodeEnv: string | undefined = process.env.NODE_ENV
): boolean {
  const host = normalizeHost(hostname);
  if (host === MARKETING_WWW_HOST) return true;
  if (host.endsWith(".vercel.app")) return true;
  return nodeEnv === "development" && (host === "localhost" || host === "127.0.0.1");
}

/**
 * Whether a shared-host request belongs to a signed-in user. Clerk cookies can
 * remain after sign-out, so a cookie alone is not enough: `verify` must return
 * the Clerk user id. Other hosts never need the answer, so `verify` is skipped.
 */
export async function resolveSharedHostSession(input: {
  hostname: string;
  hasSessionCookie: boolean;
  verify: () => Promise<string | null | undefined>;
  nodeEnv?: string;
}): Promise<boolean> {
  if (!input.hasSessionCookie) return false;
  if (!isSharedMarketingHost(input.hostname, input.nodeEnv ?? process.env.NODE_ENV)) return false;
  return Boolean(await input.verify());
}

function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/:\d+$/, "");
}

export function isMarketingApexHost(
  hostname: string,
  nodeEnv: string | undefined = process.env.NODE_ENV
): boolean {
  const host = normalizeHost(hostname);
  if (host === MARKETING_APEX_HOST) return true;
  return nodeEnv === "development" && host === MARKETING_DEV_HOST;
}

export function isMarketingWwwHost(hostname: string): boolean {
  return normalizeHost(hostname) === MARKETING_WWW_HOST;
}

export function isMarketingInternalPath(pathname: string): boolean {
  return (
    pathname === MARKETING_INTERNAL_PREFIX ||
    pathname.startsWith(`${MARKETING_INTERNAL_PREFIX}/`)
  );
}

function stripTrailingSlash(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
}

function hasPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) =>
      pathname.startsWith(prefix) ||
      (!prefix.endsWith("/") && pathname === prefix)
  );
}

function looksLikeStaticFile(pathname: string): boolean {
  const last = pathname.split("/").pop() ?? "";
  return /\.[a-z0-9]{2,12}$/i.test(last);
}

export function marketingPublicToInternal(pathname: string): string | null {
  const path = stripTrailingSlash(pathname);
  if (!(MARKETING_PUBLIC_PATHS as readonly string[]).includes(path)) return null;
  return path === "/" ? MARKETING_INTERNAL_PREFIX : `${MARKETING_INTERNAL_PREFIX}${path}`;
}

export function marketingInternalToPublic(pathname: string): string {
  const rest = pathname.slice(MARKETING_INTERNAL_PREFIX.length);
  return rest || "/";
}

/**
 * Decides how a request is handled before any Clerk or custom-domain logic.
 * `appOrigin` is the application origin (https://www.faithsouls.com in production).
 */
function isSafeToRewrite(method: string | undefined): boolean {
  const verb = (method ?? "GET").toUpperCase();
  return verb === "GET" || verb === "HEAD";
}

export function marketingHostDecision(input: {
  hostname: string;
  pathname: string;
  search: string;
  appOrigin: string;
  nodeEnv?: string;
  method?: string;
  /** Request carries a Clerk session cookie. Only used on shared hosts. */
  hasSession?: boolean;
}): MarketingHostDecision {
  const { pathname, search } = input;
  const nodeEnv = input.nodeEnv ?? process.env.NODE_ENV;
  const host = normalizeHost(input.hostname);
  const canRewrite = isSafeToRewrite(input.method);

  if (host === RETIRED_APP_HOST) {
    if (hasPrefix(pathname, WWW_PASSTHROUGH_PREFIXES)) return { action: "none" };
    if (!canRewrite) return { action: "none" };
    return { action: "redirect", location: `${MARKETING_ORIGIN}${pathname}${search}` };
  }

  // Production apex always canonicalizes to www. www itself never redirects
  // back to the apex or the retired app host, so the two hosts cannot loop.
  if (isMarketingApexHost(host, nodeEnv) && host !== MARKETING_DEV_HOST) {
    if (hasPrefix(pathname, WWW_PASSTHROUGH_PREFIXES)) return { action: "none" };
    if (APEX_PASSTHROUGH_EXACT.has(pathname)) return { action: "none" };
    if (!canRewrite) return { action: "none" };
    return { action: "redirect", location: `${MARKETING_ORIGIN}${pathname}${search}` };
  }

  if (isMarketingApexHost(host, nodeEnv)) {
    if (isMarketingInternalPath(pathname)) {
      return { action: "redirect", location: `${marketingInternalToPublic(pathname)}${search}` };
    }
    const internal = marketingPublicToInternal(pathname);
    if (internal) {
      if (!canRewrite) return { action: "none" };
      return { action: "rewrite", pathname: internal };
    }
    if (APEX_PASSTHROUGH_EXACT.has(pathname)) return { action: "none" };
    if (hasPrefix(pathname, APEX_PASSTHROUGH_PREFIXES)) return { action: "none" };
    if (looksLikeStaticFile(pathname)) return { action: "none" };
    return { action: "none" };
  }

  if (isSharedMarketingHost(host, nodeEnv)) {
    if (isMarketingInternalPath(pathname)) {
      return { action: "redirect", location: `${marketingInternalToPublic(pathname)}${search}` };
    }
    const internal = marketingPublicToInternal(pathname);
    if (!internal) return { action: "none" };
    if (!canRewrite) return { action: "none" };
    const path = stripTrailingSlash(pathname);
    if (input.hasSession && APP_OWNED_PUBLIC_PATHS.has(path)) return { action: "none" };
    return { action: "rewrite", pathname: internal };
  }

  if (isMarketingInternalPath(pathname)) {
    return {
      action: "redirect",
      location: `${MARKETING_ORIGIN}${marketingInternalToPublic(pathname)}${search}`,
    };
  }

  return { action: "none" };
}
