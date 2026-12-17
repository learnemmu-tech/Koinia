import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";

import { createNavTraceId, logNavStage } from "@/lib/nav-trace";

import {
  isChurchWebsiteAuthPath,
  isOnboardingPath,
  isSuperAdminPath,
  joinIntentSlugFromPath,
} from "@/lib/auth/auth-paths";
import { isWorkspaceRoute } from "@/lib/dashboard-routes";
import { churchGroupsRedirectPath } from "@/lib/templates/paths";
import { lookupActiveCustomDomain } from "@/lib/custom-domains/edge-lookup";
import {
  chooseDomainMapping,
  customDomainRewritePath,
  devCustomDomainCacheMapping,
  isPlatformHostname,
  isPlatformOnlyPath,
  lookupDevCustomDomain,
  parseCachedDomainMapping,
  primaryRedirectLocation,
  requestHostnameFromHeaders,
} from "@/lib/custom-domains/hostname";
import {
  isMarketingApexHost,
  isMarketingWwwHost,
  isSharedMarketingHost,
  marketingHostDecision,
  resolveSharedHostSession,
} from "@/lib/marketing/host-routing";

const AUTH_ONLY_PATHS = ["/signin", "/signup", "/forgot-password", "/sso-callback"];
const POST_AUTH_CONTINUE_PATH = "/auth/continue";

const PUBLIC_CONTENT_LIST_PATHS = [
  "/songs",
  "/sermons",
  "/articles",
  "/shorts",
  "/videos",
  "/books",
];

function isPathMatch(pathname: string, paths: string[]) {
  return paths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
}

const PROTECTED_PREFIXES = [
  "/profile",
  "/favorites",
  "/groups",
  "/community",
  "/profile/dashboard",
  "/me",
  "/settings",
  "/recently-viewed",
  "/shepherd",
  "/preview/website",
];

function isProtectedPath(pathname: string) {
  // Application home requires auth — logged-out visitors go to /signin.
  if (pathname === "/") return true;
  if (PUBLIC_CONTENT_LIST_PATHS.includes(pathname)) return false;
  if (/^\/books\/[^/]+\/order\/?$/.test(pathname)) return true;
  if (isPathMatch(pathname, PROTECTED_PREFIXES)) return true;
  if (pathname.startsWith("/prayer-requests/")) return true;
  return false;
}

function buildSignInUrl(req: NextRequest, callbackPath: string) {
  const signInUrl = new URL("/signin", req.url);
  signInUrl.searchParams.set("callbackUrl", callbackPath);
  return signInUrl;
}

function requestCallbackPath(req: NextRequest) {
  return `${req.nextUrl.pathname}${req.nextUrl.search}` || "/";
}

/**
 * Middleware performs auth-only checks. Onboarding completion is enforced from
 * PostgreSQL (`users.needs_church_onboarding`) via /auth/continue, OnboardingGuard,
 * and dashboard/onboarding layouts. Clerk session is identity only.
 */
function traceIdFor(req: NextRequest): string {
  return req.headers.get("x-fch-trace")?.slice(0, 16) || createNavTraceId();
}

function withTrace(
  response: NextResponse,
  traceId: string,
  req: NextRequest,
  startedAt: number,
  outcome: string
) {
  response.headers.set("x-fch-trace", traceId);
  logNavStage(traceId, "middleware", startedAt, {
    path: req.nextUrl.pathname,
    rsc: req.headers.get("rsc") === "1",
    outcome,
  });
  return response;
}

function requestHasClerkSession(req: NextRequest): boolean {
  if (req.cookies.get("__session")?.value) return true;
  const clientUat = req.cookies.get("__client_uat")?.value;
  return Boolean(clientUat && clientUat !== "0");
}

function continueRequest(
  req: NextRequest,
  traceId: string,
  startedAt: number,
  outcome: string
) {
  const response = NextResponse.next();
  // Set these on the response. Next copies them onto the forwarded request.
  // Replacing `request.headers` makes Next delete every header that was not
  // copied, including Clerk's auth status, so later auth() calls fail.
  response.headers.set("x-koinia-pathname", req.nextUrl.pathname);
  response.headers.set(
    "x-koinia-session",
    requestHasClerkSession(req) ? "1" : "0"
  );
  response.headers.set("x-fch-trace", traceId);
  logNavStage(traceId, "middleware", startedAt, {
    path: req.nextUrl.pathname,
    rsc: req.headers.get("rsc") === "1",
    outcome,
  });
  const joinSlug = joinIntentSlugFromPath(req.nextUrl.pathname);
  if (joinSlug) {
    response.cookies.set("fc_join_slug", joinSlug, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 45 * 60,
    });
  }
  return response;
}

function requestHostname(req: NextRequest): string {
  return requestHostnameFromHeaders({
    host: req.headers.get("host"),
    "x-forwarded-host": req.headers.get("x-forwarded-host"),
  });
}

function platformOrigin(): string {
  const app = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (app) return app.replace(/\/$/, "");
    return "https://app.faithsouls.com";
}

const DOMAIN_RESOLVE_TIMEOUT_MS = 1500;

async function fetchDomainResolve(req: NextRequest, hostname: string): Promise<unknown> {
  try {
    const resolveUrl = new URL("/api/custom-domains/resolve", req.url);
    resolveUrl.searchParams.set("hostname", hostname);
    const resolved = await fetch(resolveUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(DOMAIN_RESOLVE_TIMEOUT_MS),
      headers: {
        "x-forwarded-for": req.headers.get("x-forwarded-for") ?? "",
      },
    });
    if (!resolved.ok) return null;
    return await resolved.json();
  } catch {
    return null;
  }
}

export default clerkMiddleware(async (auth, req) => {
  const startedAt = Date.now();
  const traceId = traceIdFor(req);
  const { pathname } = req.nextUrl;
  const hostname = requestHostname(req);

  if (
    hostname &&
    (isPlatformHostname(hostname) ||
      isMarketingApexHost(hostname) ||
      isMarketingWwwHost(hostname) ||
      isSharedMarketingHost(hostname))
  ) {
    const hasSession = await resolveSharedHostSession({
      hostname,
      hasSessionCookie: requestHasClerkSession(req),
      verify: async () => (await auth()).userId,
    });
    const marketing = marketingHostDecision({
      hostname,
      pathname,
      search: req.nextUrl.search,
      appOrigin: platformOrigin(),
      method: req.method,
      hasSession,
    });
    if (marketing.action === "redirect") {
      return withTrace(
        NextResponse.redirect(new URL(marketing.location, req.url), 308),
        traceId,
        req,
        startedAt,
        "marketing-redirect"
      );
    }
    if (marketing.action === "rewrite") {
      const url = req.nextUrl.clone();
      url.pathname = marketing.pathname;
      const response = NextResponse.rewrite(url);
      response.headers.set("x-koinia-pathname", marketing.pathname);
      response.headers.set("x-koinia-session", "0");
      return withTrace(response, traceId, req, startedAt, "marketing-rewrite");
    }
  }

  if (hostname && !isPlatformHostname(hostname)) {
    if (pathname.startsWith("/api/") || pathname.startsWith("/trpc/")) {
      return continueRequest(req, traceId, startedAt, "custom-domain-api");
    }
    if (pathname === "/domain-unavailable" || pathname.startsWith("/domain-unavailable/")) {
      return continueRequest(req, traceId, startedAt, "domain-unavailable");
    }
    if (isPlatformOnlyPath(pathname)) {
      const url = new URL(`${pathname}${req.nextUrl.search}`, `${platformOrigin()}/`);
      return withTrace(
        NextResponse.redirect(url),
        traceId,
        req,
        startedAt,
        "custom-domain-platform-path"
      );
    }

    const redisMapping = await lookupActiveCustomDomain(hostname);
    const devLookup = lookupDevCustomDomain(hostname);
    let fallbackMapping = null;
    if (!redisMapping && !devLookup) {
      fallbackMapping = await fetchDomainResolve(req, hostname);
    }
    const mapping = chooseDomainMapping(
      redisMapping ?? (devLookup ? devCustomDomainCacheMapping(devLookup) : null),
      parseCachedDomainMapping(fallbackMapping, hostname)
    );
    if (!mapping) {
      const url = req.nextUrl.clone();
      url.pathname = "/domain-unavailable";
      return withTrace(
        NextResponse.rewrite(url),
        traceId,
        req,
        startedAt,
        "custom-domain-unmapped"
      );
    }

    const canonicalLocation = primaryRedirectLocation(
      mapping,
      hostname,
      pathname,
      req.nextUrl.search
    );
    const primaryHost = mapping.primaryHostname;
    const primaryConfirmed =
      canonicalLocation && primaryHost
        ? parseCachedDomainMapping(await fetchDomainResolve(req, primaryHost), primaryHost)
        : null;
    if (canonicalLocation && primaryConfirmed) {
      return withTrace(
        NextResponse.redirect(canonicalLocation, 308),
        traceId,
        req,
        startedAt,
        "custom-domain-canonical"
      );
    }

    const dest = customDomainRewritePath(mapping.slug, pathname);
    const rewriteUrl = req.nextUrl.clone();
    rewriteUrl.pathname = dest;
    const publicChurch =
      dest.startsWith("/c/") &&
      !requestHasClerkSession(req) &&
      !isChurchWebsiteAuthPath(dest);
    if (!publicChurch) {
      await auth();
    }
    const response = NextResponse.rewrite(rewriteUrl);
    response.headers.set("x-koinia-pathname", dest);
    response.headers.set(
      "x-koinia-session",
      requestHasClerkSession(req) ? "1" : "0"
    );
    return withTrace(response, traceId, req, startedAt, "custom-domain-rewrite");
  }

  // Church `/groups` is an alias of Ministries. Redirect before layouts render
  // so the document is a real HTTP 307 instead of a streamed blank shell.
  const groupsDestination = churchGroupsRedirectPath(pathname);
  if (groupsDestination) {
    const url = req.nextUrl.clone();
    url.pathname = groupsDestination;
    return withTrace(NextResponse.redirect(url), traceId, req, startedAt, "groups-redirect");
  }

  // API handlers authenticate with the Clerk Bearer token. Calling auth() here
  // can handshake-redirect the request to Clerk's origin, which makes browser
  // fetch() throw TypeError: Failed to fetch.
  // Anonymous public church pages do not need a Clerk handshake. Signed-in
  // visitors and church sign-in routes still resolve auth below.
  if (
    pathname.startsWith("/c/") &&
    !requestHasClerkSession(req) &&
    !isChurchWebsiteAuthPath(pathname)
  ) {
    return continueRequest(req, traceId, startedAt, "public-church");
  }

  if (pathname.startsWith("/api/") || pathname.startsWith("/trpc/")) {
    const isFileUpload =
      pathname.startsWith("/api/upload") ||
      pathname.startsWith("/api/shorts/upload") ||
      pathname.includes("/cover") ||
      pathname.includes("/file");
    const contentType = req.headers.get("content-type") ?? "";
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (
      !isFileUpload &&
      contentType.includes("application/json") &&
      contentLength > 2 * 1024 * 1024
    ) {
      return NextResponse.json({ error: "Request is too large." }, { status: 413 });
    }
    return continueRequest(req, traceId, startedAt, "api-skip-auth");
  }

  const requiresIdentity =
    isOnboardingPath(pathname) ||
    pathname === POST_AUTH_CONTINUE_PATH ||
    pathname.startsWith(`${POST_AUTH_CONTINUE_PATH}/`) ||
    isWorkspaceRoute(pathname) ||
    isSuperAdminPath(pathname) ||
    isProtectedPath(pathname);

  if (!requestHasClerkSession(req) && !requiresIdentity) {
    return continueRequest(req, traceId, startedAt, "public-skip-auth");
  }

  const authStarted = Date.now();
  const { userId } = await auth();
  logNavStage(traceId, "middleware.auth", authStarted, {
    path: pathname,
    rsc: req.headers.get("rsc") === "1",
    signedIn: Boolean(userId),
  });
  const isAuthenticated = Boolean(userId);

  if (isOnboardingPath(pathname)) {
    if (!isAuthenticated) {
      return withTrace(
        NextResponse.redirect(buildSignInUrl(req, requestCallbackPath(req))),
        traceId,
        req,
        startedAt,
        "signin-redirect"
      );
    }
    return continueRequest(req, traceId, startedAt, "next");
  }

  if (pathname === POST_AUTH_CONTINUE_PATH || pathname.startsWith(`${POST_AUTH_CONTINUE_PATH}/`)) {
    if (!isAuthenticated) {
      return withTrace(
        NextResponse.redirect(buildSignInUrl(req, requestCallbackPath(req))),
        traceId,
        req,
        startedAt,
        "signin-redirect"
      );
    }
    return continueRequest(req, traceId, startedAt, "next");
  }

  if (AUTH_ONLY_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return continueRequest(req, traceId, startedAt, "next");
  }

  // Legacy obscure admin UI — never leave it publicly reachable.
  if (
    pathname === "/admin-secret-xyz789" ||
    pathname.startsWith("/admin-secret-xyz789/")
  ) {
    if (!isAuthenticated) {
      return withTrace(
        NextResponse.redirect(buildSignInUrl(req, "/dashboard")),
        traceId,
        req,
        startedAt,
        "signin-redirect"
      );
    }
    return withTrace(
      NextResponse.redirect(new URL("/dashboard/content?tab=songs", req.url)),
      traceId,
      req,
      startedAt,
      "legacy-admin-redirect"
    );
  }

  if (isWorkspaceRoute(pathname) || isSuperAdminPath(pathname)) {
    if (!isAuthenticated) {
      return withTrace(
        NextResponse.redirect(
          buildSignInUrl(req, `${pathname}${req.nextUrl.search}`)
        ),
        traceId,
        req,
        startedAt,
        "signin-redirect"
      );
    }
    return continueRequest(req, traceId, startedAt, "next");
  }

  if (isProtectedPath(pathname)) {
    if (!isAuthenticated) {
      return withTrace(
        NextResponse.redirect(
          buildSignInUrl(req, `${pathname}${req.nextUrl.search}`)
        ),
        traceId,
        req,
        startedAt,
        "signin-redirect"
      );
    }
    return continueRequest(req, traceId, startedAt, "next");
  }

  return continueRequest(req, traceId, startedAt, "next");
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
