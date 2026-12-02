export const CUSTOM_DOMAIN_STATUSES = [
  "pending_dns",
  "pending_verification",
  "verified",
  "connecting",
  "ssl_pending",
  "active",
  "error",
  "failed",
  "disconnecting",
] as const;

export type CustomDomainStatus = (typeof CUSTOM_DOMAIN_STATUSES)[number];

const RESERVED_HOST_SUFFIXES = [
  "vercel.app",
  "vercel.sh",
  "now.sh",
  "localhost",
];

const PLATFORM_APEXES = ["faithsouls.com", "faithconnecthub.com"] as const;

const RESERVED_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  ...PLATFORM_APEXES,
  ...PLATFORM_APEXES.map((apex) => `www.${apex}`),
  "app.faithsouls.com",
]);

/** First labels that must never be claimed under a platform apex. */
const PLATFORM_SERVICE_LABELS = new Set([
  "www",
  "app",
  "api",
  "trpc",
  "dashboard",
  "admin",
  "super-admin",
  "auth",
  "login",
  "signin",
  "signup",
  "sso",
  "oauth",
  "clerk",
  "mail",
  "smtp",
  "email",
  "cdn",
  "static",
  "assets",
  "staging",
  "preview",
  "dev",
  "test",
  "status",
  "docs",
  "help",
  "support",
  "billing",
  "pay",
  "webhook",
  "webhooks",
  "onboarding",
  "profile",
]);

const BLOCKED_LABELS = new Set([
  "localhost",
  "internal",
  "intranet",
  "local",
  "corp",
  "private",
]);

export type HostnameParseResult =
  | { ok: true; hostname: string }
  | { ok: false; error: string };

function platformHostFromEnv(): string[] {
  const hosts: string[] = [];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl) {
    try {
      const host = new URL(appUrl).hostname.toLowerCase();
      if (host) hosts.push(host);
    } catch {
      /* ignore */
    }
  }
  const vercel = process.env.VERCEL_URL?.trim()?.toLowerCase();
  if (vercel) hosts.push(vercel.replace(/^https?:\/\//, "").split("/")[0] ?? "");
  return hosts.filter(Boolean);
}

export function reservedHostnames(): Set<string> {
  return new Set([...RESERVED_HOSTS, ...platformHostFromEnv()]);
}

function isVercelPreviewHost(host: string): boolean {
  return RESERVED_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}

/**
 * Hostnames that serve the FaithSouls application itself.
 * Custom-domain rewrites must never run on these Host values.
 */
export function isPlatformHostname(hostname: string): boolean {
  const host = stripPort(hostname);
  if (!host) return false;
  if (reservedHostnames().has(host)) return true;
  return isVercelPreviewHost(host);
}

function platformApexFor(host: string): (typeof PLATFORM_APEXES)[number] | null {
  for (const apex of PLATFORM_APEXES) {
    if (host === apex || host.endsWith(`.${apex}`)) return apex;
  }
  return null;
}

/**
 * Hostnames that cannot be registered as a church custom domain.
 * Exact platform origins stay reserved. A single non-service label under a
 * platform apex (for example gracechurch.faithsouls.com) is allowed so the
 * domain owner can test church sites without hijacking the platform origin.
 */
export function isReservedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (isPlatformHostname(host)) return true;

  const apex = platformApexFor(host);
  if (!apex) return false;
  if (host === apex) return true;

  const prefix = host.slice(0, -(apex.length + 1));
  if (!prefix || prefix.includes(".")) return true;
  return PLATFORM_SERVICE_LABELS.has(prefix);
}

export function reservedHostnameError(hostname: string): string {
  const host = hostname.toLowerCase();
  if (host === "faithsouls.com" || host === "www.faithsouls.com") {
    return "faithsouls.com is the FaithSouls platform and cannot be connected as a church website. Use a dedicated subdomain such as gracechurch.faithsouls.com, or another domain you own.";
  }
  if (isPlatformHostname(host)) {
    return "That hostname serves the FaithSouls platform and cannot be used as a church custom domain.";
  }
  if (platformApexFor(host)) {
    return "That subdomain is reserved for FaithSouls platform services. Use a dedicated church hostname such as gracechurch.faithsouls.com.";
  }
  return "That domain is reserved by FaithSouls.";
}

export function stripPort(host: string): string {
  const trimmed = host.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    return end > 0 ? trimmed.slice(1, end) : trimmed;
  }
  const colon = trimmed.lastIndexOf(":");
  if (colon > -1 && /^\d+$/.test(trimmed.slice(colon + 1))) {
    return trimmed.slice(0, colon);
  }
  return trimmed;
}

function isIpv4(host: string): boolean {
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
}

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function looksLikeIpv6(host: string): boolean {
  return host.includes(":");
}

export function parseCustomerHostname(raw: string): HostnameParseResult {
  let value = raw.trim();
  if (!value) return { ok: false, error: "Enter a domain name." };
  if (/\s/.test(value)) return { ok: false, error: "Domain names cannot contain spaces." };
  if (/[/?#@]/.test(value.replace(/^https?:\/\//i, ""))) {
    return { ok: false, error: "Enter a hostname only, without paths or credentials." };
  }

  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      if (parsed.username || parsed.password || parsed.search || parsed.hash) {
        return { ok: false, error: "Enter a hostname only." };
      }
      if (parsed.pathname && parsed.pathname !== "/") {
        return { ok: false, error: "Enter a hostname only, without a path." };
      }
      value = parsed.hostname;
    } catch {
      return { ok: false, error: "Enter a valid domain name." };
    }
  }

  value = value.replace(/\.$/, "").toLowerCase();
  if (value.startsWith("*.")) {
    return { ok: false, error: "Wildcard domains are not supported." };
  }
  if (value.includes("*")) {
    return { ok: false, error: "Invalid domain name." };
  }

  let hostname: string;
  try {
    hostname = new URL(`https://${value}`).hostname.toLowerCase();
  } catch {
    return { ok: false, error: "Enter a valid domain name." };
  }

  hostname = hostname.replace(/\.$/, "");
  if (!hostname.includes(".")) {
    return { ok: false, error: "Enter a full domain, such as yourchurch.com." };
  }
  if (isIpv4(hostname) || looksLikeIpv6(hostname)) {
    return { ok: false, error: "IP addresses cannot be used as custom domains." };
  }
  if (isIpv4(hostname) && isPrivateIpv4(hostname)) {
    return { ok: false, error: "That hostname is not allowed." };
  }
  if (hostname.length > 253) {
    return { ok: false, error: "That domain name is too long." };
  }

  const labels = hostname.split(".");
  if (labels.some((label) => !label || label.length > 63)) {
    return { ok: false, error: "Enter a valid domain name." };
  }
  if (labels.some((label) => BLOCKED_LABELS.has(label))) {
    return { ok: false, error: "That hostname is not allowed." };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(hostname)) {
    return { ok: false, error: "Enter a valid domain name." };
  }
  if (isRfc2606TestHostname(hostname)) {
    return {
      ok: false,
      error:
        ".test hostnames are for local development routing only and cannot be connected as a church domain.",
    };
  }
  if (isReservedHostname(hostname)) {
    return { ok: false, error: reservedHostnameError(hostname) };
  }

  return { ok: true, hostname };
}

export function apexHostname(hostname: string): string {
  const host = hostname.toLowerCase();
  return host.startsWith("www.") ? host.slice(4) : host;
}

export function wwwHostname(hostname: string): string {
  const apex = apexHostname(hostname);
  return `www.${apex}`;
}

export function isWwwHostname(hostname: string): boolean {
  return hostname.toLowerCase().startsWith("www.");
}

export function mapProviderToUiStatus(input: {
  verified: boolean;
  misconfigured: boolean;
  sslReady?: boolean;
}): CustomDomainStatus {
  if (input.misconfigured) return "pending_dns";
  if (!input.verified) return "pending_verification";
  if (!input.sslReady) return "ssl_pending";
  return "active";
}

/** Admin-facing reason. Does not invent DNS values; records stay on the provider payload. */
export function domainReadinessDetail(input: {
  verified: boolean;
  misconfigured: boolean;
  sslReady: boolean;
  verificationReason?: string;
}): string | null {
  if (input.misconfigured) {
    return "DNS is missing or does not match the records returned by the hosting provider.";
  }
  if (!input.verified) {
    const reason = input.verificationReason?.trim();
    return reason || "Ownership verification is still pending.";
  }
  if (!input.sslReady) {
    return "DNS is verified, but a trusted certificate for this hostname is not ready.";
  }
  return null;
}

export const TLS_PROBE_TIMEOUT_MS = 4000;

export type TlsObservation = {
  authorized: boolean;
  authorizationError?: string;
  timedOut?: boolean;
  /** Present only for tests. The probe never sends HTTP or follows this status. */
  httpStatus?: number;
};

export type TlsProbePlan = {
  host: string;
  port: 443;
  servername: string;
  rejectUnauthorized: true;
  followRedirects: false;
  timeoutMs: number;
};

/** Connect only to the validated hostname on port 443. No URL, no redirects. */
export function tlsProbePlan(hostname: string): TlsProbePlan | null {
  const parsed = parseCustomerHostname(hostname);
  if (!parsed.ok) return null;
  return {
    host: parsed.hostname,
    port: 443,
    servername: parsed.hostname,
    rejectUnauthorized: true,
    followRedirects: false,
    timeoutMs: TLS_PROBE_TIMEOUT_MS,
  };
}

export function tlsFailureReason(
  observation: TlsObservation
): "ready" | "mismatch" | "expired" | "untrusted" | "timeout" | "unavailable" {
  if (observation.timedOut) return "timeout";
  if (observation.authorized) return "ready";
  const code = (observation.authorizationError ?? "").toUpperCase();
  if (code.includes("ALTNAME") || code.includes("HOSTNAME")) return "mismatch";
  if (code.includes("EXPIRED")) return "expired";
  if (
    code.includes("UNABLE_TO_VERIFY") ||
    code.includes("SELF_SIGNED") ||
    code.includes("UNTRUSTED") ||
    code.includes("CERT_CHAIN")
  ) {
    return "untrusted";
  }
  return "unavailable";
}

/**
 * SSL is ready only for an attached project domain with either a matching
 * issued certificate or a trusted TLS handshake for that exact hostname.
 * HTTP status is not consulted. DNS verification alone is not enough.
 */
export function sslReadyFromEvidence(input: {
  attached: boolean;
  issuedCertMatch: boolean;
  probe: TlsObservation | null;
}): boolean {
  if (!input.attached) return false;
  if (input.issuedCertMatch) return true;
  if (!input.probe) return false;
  return tlsFailureReason(input.probe) === "ready";
}

/**
 * True only when a certificate from GET /v8/certs lists this hostname in `cns`
 * and `expiresAt` is still in the future. DNS `verified` and `misconfigured`
 * are not certificate evidence.
 */
export function issuedCertificateCoversHostname(
  certs: unknown,
  hostname: string,
  now = Date.now()
): boolean {
  if (!Array.isArray(certs)) return false;
  const host = hostname.toLowerCase();
  for (const cert of certs) {
    if (!cert || typeof cert !== "object") continue;
    const row = cert as { cns?: unknown; expiresAt?: unknown };
    const expires =
      typeof row.expiresAt === "number" ? row.expiresAt : Number(row.expiresAt);
    if (!Number.isFinite(expires) || expires <= now) continue;
    if (!Array.isArray(row.cns)) continue;
    if (row.cns.some((cn) => typeof cn === "string" && cn.toLowerCase() === host)) {
      return true;
    }
  }
  return false;
}

export function pairedHostname(hostname: string): string {
  return isWwwHostname(hostname) ? apexHostname(hostname) : wwwHostname(hostname);
}

export function chooseDomainMapping<T>(primary: T | null, fallback: T | null): T | null {
  return primary ?? fallback;
}

export type DomainRoutingDecision =
  | { action: "platform" }
  | { action: "rewrite"; slug: string; pathname: string }
  | { action: "redirect"; location: string }
  | { action: "unavailable" }
  | { action: "platform-redirect"; location: string };

const PLATFORM_ONLY_PREFIXES = [
  "/dashboard",
  "/settings",
  "/super-admin",
  "/onboarding",
  "/auth/",
  "/profile",
  "/admin",
];

export function isPlatformOnlyPath(pathname: string): boolean {
  return PLATFORM_ONLY_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function customDomainRewritePath(slug: string, pathname: string): string {
  const path = pathname === "/" ? "" : pathname;
  return `/c/${encodeURIComponent(slug)}${path}`;
}

export type ProviderDnsRecord = {
  type: string;
  name: string;
  value: string;
  ttl?: number | null;
};

/** Registrar host for a customer hostname (`revive-test` for revive-test.faithsouls.com). */
export function dnsInstructionHost(hostname: string): string {
  const host = hostname.toLowerCase();
  const labels = host.split(".").filter(Boolean);
  if (labels.length <= 2) return "@";
  return labels.slice(0, -2).join(".");
}

function providerRecordValues(item: unknown): string[] {
  if (typeof item === "string" && item.trim()) return [item.trim()];
  if (item && typeof item === "object" && "value" in item) {
    const value = (item as { value?: unknown }).value;
    if (typeof value === "string" && value.trim()) return [value.trim()];
    if (Array.isArray(value)) {
      return value.filter((entry): entry is string => typeof entry === "string" && Boolean(entry.trim()));
    }
  }
  return [];
}

function rankedProviderValues(items: unknown[]): string[] {
  const objects = items.filter(
    (item): item is { rank?: unknown; value?: unknown } =>
      Boolean(item) && typeof item === "object"
  );
  const ranked = objects.filter((item) => typeof item.rank === "number");
  if (ranked.length > 0) {
    const best = Math.min(...ranked.map((item) => Number(item.rank)));
    return ranked.filter((item) => Number(item.rank) === best).flatMap(providerRecordValues);
  }
  const first = items[0];
  return first === undefined ? [] : providerRecordValues(first);
}

/**
 * DNS rows shown to admins. Subdomains get CNAME instructions only (never apex A/@),
 * so GoDaddy testers do not change faithsouls.com or www.
 */
export function dnsRecordsFromProviderPayload(
  hostname: string,
  payload: Record<string, unknown>
): ProviderDnsRecord[] {
  const records: ProviderDnsRecord[] = [];
  const hostLabel = dnsInstructionHost(hostname);
  const isApex = hostLabel === "@";

  const verification = payload.verification;
  if (Array.isArray(verification)) {
    for (const item of verification) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const type = String(row.type ?? "").toUpperCase();
      const value = String(row.value ?? "");
      const domain = String(row.domain ?? row.name ?? "");
      if (type && value) {
        records.push({ type, name: domain || hostLabel, value });
      }
    }
  }

  const recommendedCname = payload.recommendedCNAME;
  const cnameSource = Array.isArray(recommendedCname) ? recommendedCname : payload.cnames;
  if (Array.isArray(cnameSource)) {
    for (const value of rankedProviderValues(cnameSource)) {
      records.push({ type: "CNAME", name: isApex ? "www" : hostLabel, value });
    }
  }

  if (isApex) {
    const recommendedA = payload.recommendedIPv4;
    const aSource = Array.isArray(recommendedA) ? recommendedA : payload.aValues;
    if (Array.isArray(aSource)) {
      for (const value of rankedProviderValues(aSource)) {
        records.push({ type: "A", name: "@", value });
      }
    }
  }

  const unique = new Map<string, ProviderDnsRecord>();
  for (const record of records) {
    unique.set(`${record.type}:${record.name}:${record.value}`, record);
  }
  return [...unique.values()];
}

/** Same rule as `isValidChurchSlug` in church-scope (kept local for Edge/tests). */
function isValidChurchSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 2;
}

/** RFC 2606 `.test` TLD — local simulation only, never a registrable customer domain. */
const LOCAL_TEST_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.test$/;

export function isRfc2606TestHostname(hostname: string): boolean {
  return LOCAL_TEST_HOST_RE.test(stripPort(hostname));
}

export type DevCustomDomainLookup = {
  hostname: string;
  slug: string;
};

/**
 * Parses `hostname:slug` pairs. Returns an empty map unless `nodeEnv` is
 * exactly `development`. Production and test Node environments ignore the
 * value so a leaked env var cannot activate this in production.
 */
export function parseDevCustomDomainMappings(
  raw: string | undefined,
  nodeEnv: string
): Map<string, string> {
  const mappings = new Map<string, string>();
  if (nodeEnv !== "development") return mappings;
  if (!raw?.trim()) return mappings;

  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(":");
    if (colon < 1) continue;
    const hostname = stripPort(trimmed.slice(0, colon).trim().toLowerCase());
    const slug = trimmed.slice(colon + 1).trim().toLowerCase();
    if (!isRfc2606TestHostname(hostname)) continue;
    if (hostname === "faithsouls.test" || hostname === "www.faithsouls.test") continue;
    if (isPlatformHostname(hostname)) continue;
    if (!isValidChurchSlug(slug)) continue;
    mappings.set(hostname, slug);
  }
  return mappings;
}

export function lookupDevCustomDomain(
  hostname: string,
  options?: { nodeEnv?: string; mappings?: string }
): DevCustomDomainLookup | null {
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? "";
  if (nodeEnv !== "development") return null;
  const host = stripPort(hostname);
  if (!isRfc2606TestHostname(host)) return null;
  const slug = parseDevCustomDomainMappings(
    options?.mappings ?? process.env.CUSTOM_DOMAIN_DEV_MAPPINGS,
    nodeEnv
  ).get(host);
  if (!slug) return null;
  return { hostname: host, slug };
}

export function devCustomDomainCacheMapping(
  lookup: DevCustomDomainLookup
): CachedDomainMapping {
  return {
    hostname: lookup.hostname,
    slug: lookup.slug,
    churchId: "00000000-0000-4000-8000-000000000001",
    status: "active",
    primaryHostname: null,
  };
}

/** Conservative TTL so a revoked mapping cannot live in Redis indefinitely. */
export const CUSTOM_DOMAIN_CACHE_TTL_SECONDS = 60;

export function cacheSetCommand(hostname: string, payload: string): unknown[] {
  return [
    "SET",
    `fch-cdomain:${hostname.toLowerCase()}`,
    payload,
    "EX",
    String(CUSTOM_DOMAIN_CACHE_TTL_SECONDS),
  ];
}

export type CachedDomainMapping = {
  hostname: string;
  slug: string;
  churchId: string;
  status: "active";
  primaryHostname: string | null;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isRoutableCustomDomainStatus(status: string | null | undefined): boolean {
  return status === "active";
}

export function requestHostnameFromHeaders(headers: {
  host?: string | null;
  "x-forwarded-host"?: string | null;
}): string {
  return stripPort(headers.host ?? "");
}

function validCustomerHostname(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const parsed = parseCustomerHostname(value);
  if (!parsed.ok) return null;
  if (isReservedHostname(parsed.hostname)) return null;
  return parsed.hostname;
}

export function parseCachedDomainMapping(
  raw: unknown,
  requestHostname: string
): CachedDomainMapping | null {
  const expectedHost = stripPort(requestHostname);
  if (!expectedHost) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  const row = raw as Record<string, unknown>;
  const hostname = validCustomerHostname(row.hostname);
  if (!hostname || hostname !== expectedHost) return null;
  if (typeof row.slug !== "string" || !isValidChurchSlug(row.slug)) return null;
  let churchId = "";
  if (row.churchId != null) {
    if (typeof row.churchId !== "string" || !UUID_RE.test(row.churchId)) return null;
    churchId = row.churchId;
  }
  if (row.status !== "active") return null;

  let primaryHostname: string | null = null;
  if (row.primaryHostname != null) {
    if (typeof row.primaryHostname !== "string") return null;
    const primary = validCustomerHostname(row.primaryHostname);
    if (!primary) return null;
    primaryHostname = primary;
  }

  return {
    hostname,
    slug: row.slug,
    churchId,
    status: "active",
    primaryHostname,
  };
}

export function primaryRedirectLocation(
  mapping: CachedDomainMapping,
  requestHostname: string,
  pathname: string,
  search: string
): string | null {
  const host = stripPort(requestHostname);
  const primary = mapping.primaryHostname;
  if (!primary || primary === host) return null;
  if (primary === mapping.hostname) return null;
  if (!isRoutableCustomDomainStatus(mapping.status)) return null;
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `https://${primary}${path}${search}`;
}

export function canClaimHostname(input: {
  existingChurchId: string | null;
  requesterChurchId: string;
  existingStatus: string | null;
}): { ok: true } | { ok: false; error: string } {
  if (!input.existingChurchId) return { ok: true };
  if (input.existingChurchId === input.requesterChurchId) {
    if (input.existingStatus === "disconnecting") {
      return {
        ok: false,
        error: "This domain is still disconnecting. Retry disconnect before connecting it again.",
      };
    }
    return { ok: true };
  }
  return {
    ok: false,
    error: "This domain is already connected to another church.",
  };
}

export function interpretAddProjectDomainHttp(status: number): "created" | "conflict" | "error" {
  if (status === 409) return "conflict";
  if (status >= 200 && status < 300) return "created";
  return "error";
}

export function publicChurchDomainStorageError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  if (
    code === "42P01" ||
    (/church_custom_domains/i.test(message) && /does not exist|undefined table/i.test(message))
  ) {
    return "Custom domain storage is missing from this database. Apply drizzle/0036_church_custom_domains.sql on the local Postgres instance, then reload.";
  }
  return "Unable to load domains.";
}

export function vercelDomainsMissingConfigMessage(input: {
  token?: string | null;
  projectId?: string | null;
  nodeEnv?: string | null;
}): string | null {
  const token = input.token?.trim();
  const projectId = input.projectId?.trim();
  if (token && projectId) return null;
  const local = input.nodeEnv === "development";
  if (local && !token && !projectId) {
    return "Custom domain Connect calls the Vercel Domains API even when FaithSouls runs locally. Add VERCEL_TOKEN and VERCEL_PROJECT_ID to .env.local (server-only), then restart next dev. Connecting a real hostname will register it on that Vercel project.";
  }
  if (local && !token) {
    return "Custom domain Connect needs VERCEL_TOKEN in .env.local. Restart next dev after adding it.";
  }
  if (local && !projectId) {
    return "Custom domain Connect needs VERCEL_PROJECT_ID in .env.local (the Vercel project that should receive customer hostnames). Restart next dev after adding it.";
  }
  return "Custom domains are not configured on this FaithSouls deployment.";
}

export function domainOwnedByChurch(rowChurchId: string, requestChurchId: string): boolean {
  return rowChurchId === requestChurchId;
}

export function nextDisconnectOutcome(input: {
  cacheInvalidated: boolean;
  vercelRemoved: boolean;
}): "complete" | "cache_failed" | "provider_failed" {
  if (!input.cacheInvalidated) return "cache_failed";
  if (!input.vercelRemoved) return "provider_failed";
  return "complete";
}

export function httpsStatusLabel(sslStatus: string): string {
  if (sslStatus === "ready") return "SSL ready";
  if (sslStatus === "pending") return "SSL pending";
  return "SSL not confirmed";
}

export function httpsStatusFromProvider(input: {
  verified: boolean;
  misconfigured: boolean;
  sslReady?: boolean;
}): "pending" | "ready" | "unknown" {
  if (input.sslReady) return "ready";
  if (!input.verified || input.misconfigured) return "pending";
  return "unknown";
}
