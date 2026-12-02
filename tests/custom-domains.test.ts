import assert from "node:assert/strict";
import test from "node:test";

import {
  churchDomainNotifyPlan,
  churchDomainRequestError,
  parseChurchDomainResponseText,
  shouldStartCustomDomainConnect,
} from "../src/lib/custom-domains/client-fetch.ts";
import {
  CUSTOM_DOMAIN_CACHE_TTL_SECONDS,
  cacheSetCommand,
  canClaimHostname,
  customDomainRewritePath,
  devCustomDomainCacheMapping,
  dnsInstructionHost,
  dnsRecordsFromProviderPayload,
  domainOwnedByChurch,
  domainReadinessDetail,
  httpsStatusFromProvider,
  sslReadyFromEvidence,
  tlsFailureReason,
  tlsProbePlan,
  httpsStatusLabel,
  issuedCertificateCoversHostname,
  interpretAddProjectDomainHttp,
  isPlatformHostname,
  isPlatformOnlyPath,
  isReservedHostname,
  isRfc2606TestHostname,
  lookupDevCustomDomain,
  isRoutableCustomDomainStatus,
  mapProviderToUiStatus,
  nextDisconnectOutcome,
  pairedHostname,
  chooseDomainMapping,
  parseCachedDomainMapping,
  parseCustomerHostname,
  publicChurchDomainStorageError,
  vercelDomainsMissingConfigMessage,
  parseDevCustomDomainMappings,
  primaryRedirectLocation,
  requestHostnameFromHeaders,
  stripPort,
} from "../src/lib/custom-domains/hostname.ts";

const CHURCH_A = "11111111-1111-4111-8111-111111111111";
const CHURCH_B = "22222222-2222-4222-8222-222222222222";

function mapping(overrides: Record<string, unknown> = {}) {
  return {
    hostname: "www.grace.example",
    slug: "grace-church",
    churchId: CHURCH_A,
    status: "active",
    primaryHostname: null,
    ...overrides,
  };
}

test("normalizes hostnames and rejects invalid input", () => {
  assert.equal(parseCustomerHostname("WWW.Example.COM.").ok, true);
  assert.equal(
    (parseCustomerHostname("https://www.Example.com") as { hostname?: string }).hostname,
    "www.example.com"
  );
  assert.equal(parseCustomerHostname("gracegospelchurch.com/path").ok, false);
  assert.equal(parseCustomerHostname("https://example.com/about").ok, false);
  assert.equal(parseCustomerHostname("user:pass@example.com").ok, false);
  assert.equal(parseCustomerHostname("localhost").ok, false);
  assert.equal(parseCustomerHostname("127.0.0.1").ok, false);
  assert.equal(parseCustomerHostname("10.0.0.5").ok, false);
  assert.equal(parseCustomerHostname("*.example.com").ok, false);
  assert.equal(parseCustomerHostname("faithsouls.com").ok, false);
  assert.equal(parseCustomerHostname("not a domain").ok, false);
  assert.equal(stripPort("example.com:443"), "example.com");
});

test("reserved FaithSouls and platform hosts cannot be registered", () => {
  assert.equal(isReservedHostname("faithsouls.com"), true);
  assert.equal(isReservedHostname("www.faithsouls.com"), true);
  assert.equal(isReservedHostname("www.faithconnecthub.com"), true);
  assert.equal(isReservedHostname("something.vercel.app"), true);
  assert.equal(isReservedHostname("dashboard.faithsouls.com"), true);
  assert.equal(isReservedHostname("api.faithsouls.com"), true);
  assert.equal(isReservedHostname("gracegospelchurch.com"), false);
  assert.equal(isReservedHostname("church.faithsouls.com"), false);
  assert.equal(isReservedHostname("gracechurch.faithsouls.com"), false);
  const root = parseCustomerHostname("faithsouls.com");
  assert.equal(root.ok, false);
  if (!root.ok) {
    assert.match(root.error, /platform/i);
    assert.match(root.error, /gracechurch\.faithsouls\.com/);
  }
  assert.equal(parseCustomerHostname("www.faithsouls.com").ok, false);
  assert.equal(parseCustomerHostname("dashboard.faithsouls.com").ok, false);
  assert.equal(parseCustomerHostname("gracechurch.faithsouls.com").ok, true);
  assert.equal(parseCustomerHostname("revive-test.faithsouls.com").ok, true);
  assert.equal(parseCustomerHostname("test.faithsouls.com").ok, false);
  assert.equal(parseCustomerHostname("www.yourchurch.com").ok, true);
});

test("platform origin Hosts skip custom-domain rewrites; church subdomains do not", () => {
  assert.equal(isPlatformHostname("faithsouls.com"), true);
  assert.equal(isPlatformHostname("www.faithsouls.com"), true);
  assert.equal(isPlatformHostname("gracechurch.faithsouls.com"), false);
  assert.equal(isPlatformOnlyPath("/dashboard"), true);
  assert.equal(isPlatformOnlyPath("/api/church-domains"), false);
  assert.equal(isPlatformOnlyPath("/about"), false);
});

test("only verified, configured domains become active for routing", () => {
  assert.equal(
    mapProviderToUiStatus({ verified: false, misconfigured: true }),
    "pending_dns"
  );
  assert.equal(
    mapProviderToUiStatus({ verified: false, misconfigured: false }),
    "pending_verification"
  );
  assert.equal(
    mapProviderToUiStatus({ verified: true, misconfigured: true }),
    "pending_dns"
  );
  assert.equal(
    mapProviderToUiStatus({ verified: true, misconfigured: false }),
    "ssl_pending"
  );
  assert.equal(
    mapProviderToUiStatus({ verified: true, misconfigured: false, sslReady: true }),
    "active"
  );
});

test("custom-domain routing rewrites to the existing church site path", () => {
  assert.equal(customDomainRewritePath("gracegospelchurch", "/"), "/c/gracegospelchurch");
  assert.equal(
    customDomainRewritePath("gracegospelchurch", "/about"),
    "/c/gracegospelchurch/about"
  );
  assert.equal(isPlatformOnlyPath("/dashboard"), true);
  assert.equal(isPlatformOnlyPath("/about"), false);
});

test("pending and inactive cached domains never rewrite", () => {
  assert.equal(parseCachedDomainMapping(mapping({ status: "pending_dns" }), "www.grace.example"), null);
  assert.equal(parseCachedDomainMapping(mapping({ status: "pending_verification" }), "www.grace.example"), null);
  assert.equal(parseCachedDomainMapping(mapping({ status: "disconnecting" }), "www.grace.example"), null);
  assert.equal(parseCachedDomainMapping(mapping({ status: "error" }), "www.grace.example"), null);
  assert.equal(isRoutableCustomDomainStatus("pending_dns"), false);
  assert.equal(isRoutableCustomDomainStatus("disconnecting"), false);
  assert.equal(isRoutableCustomDomainStatus("active"), true);
});

test("invalid slugs never rewrite", () => {
  assert.equal(parseCachedDomainMapping(mapping({ slug: "../admin" }), "www.grace.example"), null);
  assert.equal(parseCachedDomainMapping(mapping({ slug: "A" }), "www.grace.example"), null);
  assert.equal(parseCachedDomainMapping(mapping({ slug: "ok slug" }), "www.grace.example"), null);
});

test("cached hostname mismatching the request hostname never rewrites", () => {
  assert.equal(
    parseCachedDomainMapping(mapping({ hostname: "www.other.example" }), "www.grace.example"),
    null
  );
});

test("malformed cache payloads never rewrite", () => {
  assert.equal(parseCachedDomainMapping(null, "www.grace.example"), null);
  assert.equal(parseCachedDomainMapping("active", "www.grace.example"), null);
  assert.equal(parseCachedDomainMapping([], "www.grace.example"), null);
  assert.equal(parseCachedDomainMapping({ slug: "grace-church" }, "www.grace.example"), null);
  assert.equal(
    parseCachedDomainMapping(mapping({ churchId: "not-a-uuid" }), "www.grace.example"),
    null
  );
  assert.equal(
    parseCachedDomainMapping(mapping({ primaryHostname: "not a host" }), "www.grace.example"),
    null
  );
});

test("platform-managed church subdomain can rewrite; platform origin cannot be a mapping", () => {
  const parsed = parseCachedDomainMapping(
    mapping({ hostname: "gracechurch.faithsouls.com" }),
    "gracechurch.faithsouls.com"
  );
  assert.ok(parsed);
  assert.equal(
    customDomainRewritePath(parsed!.slug, "/"),
    "/c/grace-church"
  );
  assert.equal(
    parseCachedDomainMapping(mapping({ hostname: "faithsouls.com" }), "faithsouls.com"),
    null
  );
});

test("valid cache payload rewrites only when hostname, slug, and status match", () => {
  const parsed = parseCachedDomainMapping(mapping(), "www.grace.example");
  assert.ok(parsed);
  assert.equal(parsed?.slug, "grace-church");
  assert.equal(customDomainRewritePath(parsed!.slug, "/sermons"), "/c/grace-church/sermons");
});

test("cache lookup failure fails closed", () => {
  assert.equal(parseCachedDomainMapping(undefined, "www.grace.example"), null);
});

test("cached entries use a finite TTL", () => {
  assert.equal(CUSTOM_DOMAIN_CACHE_TTL_SECONDS, 60);
  const command = cacheSetCommand("www.grace.example", "{}");
  assert.deepEqual(command.slice(3), ["EX", "60"]);
  assert.ok(CUSTOM_DOMAIN_CACHE_TTL_SECONDS < 24 * 60 * 60);
});

test("Host is used instead of spoofed x-forwarded-host", () => {
  assert.equal(
    requestHostnameFromHeaders({
      host: "www.grace.example",
      "x-forwarded-host": "evil.example",
    }),
    "www.grace.example"
  );
  assert.equal(
    requestHostnameFromHeaders({
      host: null,
      "x-forwarded-host": "evil.example",
    }),
    ""
  );
});

test("disconnect outcomes never report success when cache or Vercel fail", () => {
  assert.equal(
    nextDisconnectOutcome({ cacheInvalidated: false, vercelRemoved: true }),
    "cache_failed"
  );
  assert.equal(
    nextDisconnectOutcome({ cacheInvalidated: true, vercelRemoved: false }),
    "provider_failed"
  );
  assert.equal(
    nextDisconnectOutcome({ cacheInvalidated: true, vercelRemoved: true }),
    "complete"
  );
});

test("disconnect-pending hostnames cannot be claimed by another church", () => {
  const claim = canClaimHostname({
    existingChurchId: CHURCH_A,
    requesterChurchId: CHURCH_B,
    existingStatus: "disconnecting",
  });
  assert.equal(claim.ok, false);
});

test("same church cannot reconnect while disconnecting", () => {
  const claim = canClaimHostname({
    existingChurchId: CHURCH_A,
    requesterChurchId: CHURCH_A,
    existingStatus: "disconnecting",
  });
  assert.equal(claim.ok, false);
});

test("HTTP 409 is conflict, not ownership", () => {
  assert.equal(interpretAddProjectDomainHttp(409), "conflict");
  assert.equal(interpretAddProjectDomainHttp(200), "created");
  assert.equal(interpretAddProjectDomainHttp(500), "error");
});

test("another church reserved hostname is rejected", () => {
  const claim = canClaimHostname({
    existingChurchId: CHURCH_A,
    requesterChurchId: CHURCH_B,
    existingStatus: "active",
  });
  assert.equal(claim.ok, false);
});

test("cross-church domain management is rejected", () => {
  assert.equal(domainOwnedByChurch(CHURCH_A, CHURCH_B), false);
  assert.equal(domainOwnedByChurch(CHURCH_A, CHURCH_A), true);
});

test("primary redirect cannot target an inactive or foreign hostname", () => {
  const active = parseCachedDomainMapping(
    mapping({ primaryHostname: "www.primary.example" }),
    "www.grace.example"
  );
  assert.ok(active);
  assert.equal(
    primaryRedirectLocation(active!, "www.grace.example", "/", ""),
    "https://www.primary.example/"
  );

  assert.equal(
    parseCachedDomainMapping(
      mapping({ primaryHostname: "faithsouls.com" }),
      "www.grace.example"
    ),
    null
  );

  const sameHost = parseCachedDomainMapping(
    mapping({ primaryHostname: "www.grace.example" }),
    "www.grace.example"
  );
  assert.ok(sameHost);
  assert.equal(primaryRedirectLocation(sameHost!, "www.grace.example", "/", ""), null);
});

test("invalid primary hostname cannot redirect", () => {
  assert.equal(
    parseCachedDomainMapping(mapping({ primaryHostname: "localhost" }), "www.grace.example"),
    null
  );
});

test("SSL ready is labeled only when an unexpired issued certificate covers the hostname", () => {
  const now = 1_700_000_000_000;
  assert.equal(httpsStatusFromProvider({ verified: true, misconfigured: false }), "unknown");
  assert.equal(httpsStatusFromProvider({ verified: true, misconfigured: false, sslReady: true }), "ready");
  assert.equal(httpsStatusFromProvider({ verified: false, misconfigured: true }), "pending");
  assert.equal(httpsStatusLabel("ready"), "SSL ready");
  assert.equal(httpsStatusLabel("unknown"), "SSL not confirmed");
  assert.equal(httpsStatusLabel("pending"), "SSL pending");
  assert.equal(
    issuedCertificateCoversHostname(
      [{ cns: ["GraceChurch.com"], expiresAt: now + 1000 }],
      "gracechurch.com",
      now
    ),
    true
  );
  assert.equal(
    issuedCertificateCoversHostname(
      [{ cns: ["gracechurch.com"], expiresAt: now }],
      "gracechurch.com",
      now
    ),
    false
  );
  assert.equal(
    issuedCertificateCoversHostname(
      [{ cns: ["www.gracechurch.com"], expiresAt: now + 1000 }],
      "gracechurch.com",
      now
    ),
    false
  );
  assert.equal(mapProviderToUiStatus({ verified: true, misconfigured: false }), "ssl_pending");
  assert.equal(
    domainReadinessDetail({
      verified: true,
      misconfigured: false,
      sslReady: false,
    }),
    "DNS is verified, but a trusted certificate for this hostname is not ready."
  );
  assert.match(
    domainReadinessDetail({
      verified: false,
      misconfigured: true,
      sslReady: false,
    }) ?? "",
    /DNS/
  );
});

test("TLS readiness requires an attached domain and a trusted handshake for that hostname", () => {
  const plan = tlsProbePlan("gracechurch.com");
  assert.equal(plan?.host, "gracechurch.com");
  assert.equal(plan?.servername, "gracechurch.com");
  assert.equal(plan?.port, 443);
  assert.equal(plan?.rejectUnauthorized, true);
  assert.equal(plan?.followRedirects, false);
  assert.equal(tlsProbePlan("https://evil.example/path"), null);
  assert.equal(tlsProbePlan("127.0.0.1"), null);

  assert.equal(
    sslReadyFromEvidence({
      attached: true,
      issuedCertMatch: false,
      probe: { authorized: true, httpStatus: 404 },
    }),
    true
  );
  assert.equal(tlsFailureReason({ authorized: true, httpStatus: 404 }), "ready");
  assert.equal(
    tlsFailureReason({ authorized: false, authorizationError: "ERR_TLS_CERT_ALTNAME_INVALID" }),
    "mismatch"
  );
  assert.equal(
    tlsFailureReason({ authorized: false, authorizationError: "CERT_HAS_EXPIRED" }),
    "expired"
  );
  assert.equal(
    tlsFailureReason({ authorized: false, authorizationError: "SELF_SIGNED_CERT_IN_CHAIN" }),
    "untrusted"
  );
  assert.equal(tlsFailureReason({ authorized: false, timedOut: true }), "timeout");
  assert.equal(
    sslReadyFromEvidence({
      attached: true,
      issuedCertMatch: false,
      probe: { authorized: false, authorizationError: "CERT_HAS_EXPIRED" },
    }),
    false
  );
  assert.equal(
    sslReadyFromEvidence({
      attached: false,
      issuedCertMatch: false,
      probe: { authorized: true },
    }),
    false
  );
  assert.equal(
    sslReadyFromEvidence({ attached: true, issuedCertMatch: false, probe: null }),
    false
  );
  assert.equal(
    mapProviderToUiStatus({ verified: true, misconfigured: false, sslReady: false }),
    "ssl_pending"
  );
});

const DEV_MAP = "revivechurch.test:revive-church,emmanuelchurch.test:emmanuel-church";

test("local .test hostnames normalize and map only in development", () => {
  assert.equal(isRfc2606TestHostname("revivechurch.test"), true);
  assert.equal(isRfc2606TestHostname("ReviveChurch.TEST"), true);
  assert.equal(isRfc2606TestHostname("revivechurch.com"), false);
  assert.equal(isRfc2606TestHostname("faithsouls.com"), false);

  const parsed = parseDevCustomDomainMappings(DEV_MAP, "development");
  assert.equal(parsed.get("revivechurch.test"), "revive-church");
  assert.equal(parsed.get("emmanuelchurch.test"), "emmanuel-church");

  const hit = lookupDevCustomDomain("ReviveChurch.test", {
    nodeEnv: "development",
    mappings: DEV_MAP,
  });
  assert.deepEqual(hit, { hostname: "revivechurch.test", slug: "revive-church" });
  assert.equal(
    customDomainRewritePath(hit!.slug, "/"),
    "/c/revive-church"
  );
  assert.equal(isPlatformOnlyPath("/dashboard"), true);
});

test("production rejects .test mappings even if the env var is set", () => {
  assert.equal(parseDevCustomDomainMappings(DEV_MAP, "production").size, 0);
  assert.equal(parseDevCustomDomainMappings(DEV_MAP, "test").size, 0);
  assert.equal(
    lookupDevCustomDomain("revivechurch.test", {
      nodeEnv: "production",
      mappings: DEV_MAP,
    }),
    null
  );
  assert.equal(parseCustomerHostname("revivechurch.test").ok, false);
  assert.equal(parseCustomerHostname("emmanuelchurch.test").ok, false);
  assert.equal(
    parseCachedDomainMapping(
      mapping({ hostname: "revivechurch.test", slug: "revive-church" }),
      "revivechurch.test"
    ),
    null
  );
});

test("dev mappings keep tenant isolation and reject invalid entries", () => {
  const parsed = parseDevCustomDomainMappings(
    "revivechurch.test:revive-church,emmanuelchurch.test:emmanuel-church,revivechurch.com:revive-church,faithsouls.test:revive-church,evil.test:../x",
    "development"
  );
  assert.equal(parsed.get("revivechurch.test"), "revive-church");
  assert.notEqual(parsed.get("revivechurch.test"), parsed.get("emmanuelchurch.test"));
  assert.equal(parsed.has("revivechurch.com"), false);
  assert.equal(parsed.has("faithsouls.test"), false);
  assert.equal(parsed.has("evil.test"), false);
  assert.equal(isReservedHostname("faithsouls.com"), true);
});

test("typing a hostname does not start Connect", () => {
  assert.equal(shouldStartCustomDomainConnect("input-change"), false);
  assert.equal(shouldStartCustomDomainConnect("connect-click"), true);
});

test("GET domains maps a missing table to an actionable message without leaking internals", () => {
  const missing = publicChurchDomainStorageError({
    code: "42P01",
    message: 'relation "church_custom_domains" does not exist',
  });
  assert.match(missing, /0036_church_custom_domains/);
  assert.doesNotMatch(missing, /postgres:\/\//);
  assert.doesNotMatch(missing, /VERCEL_TOKEN/);
  assert.equal(
    publicChurchDomainStorageError(new Error("connection refused")),
    "Unable to load domains."
  );
});

test("local Connect explains missing Vercel API credentials instead of a generic deployment error", () => {
  const missingBoth = vercelDomainsMissingConfigMessage({
    token: "",
    projectId: "",
    nodeEnv: "development",
  });
  assert.match(missingBoth ?? "", /VERCEL_TOKEN/);
  assert.match(missingBoth ?? "", /VERCEL_PROJECT_ID/);
  assert.match(missingBoth ?? "", /locally/);
  assert.equal(
    vercelDomainsMissingConfigMessage({
      token: "tok",
      projectId: "prj",
      nodeEnv: "development",
    }),
    null
  );
  assert.equal(
    vercelDomainsMissingConfigMessage({
      token: "",
      projectId: "",
      nodeEnv: "production",
    }),
    "Custom domains are not configured on this FaithSouls deployment."
  );
  assert.equal(parseCustomerHostname("futureblock.in").ok, true);
  assert.equal(parseCustomerHostname("faithsouls.com").ok, false);
});

test("Connect UI handles reserved-domain JSON, empty bodies, and invalid JSON", () => {
  const reservedText =
    '{"error":"faithsouls.com is the FaithSouls platform and cannot be connected as a church website. Use a dedicated subdomain such as gracechurch.faithsouls.com, or another domain you own."}';
  const reserved = parseChurchDomainResponseText(400, false, reservedText);
  const reservedPlan = churchDomainNotifyPlan(reserved);
  assert.equal(reserved.parseFailed, false);
  assert.match(reservedPlan.error ?? "", /FaithSouls platform/);
  assert.equal(reservedPlan.success, false);
  assert.equal(reservedPlan.warning, null);

  const empty = parseChurchDomainResponseText(502, false, "");
  assert.equal(empty.empty, true);
  assert.equal(
    churchDomainRequestError(empty, "Unable to update the domain."),
    "Unable to update the domain."
  );
  assert.doesNotMatch(
    churchDomainRequestError(empty, "Unable to update the domain.") ?? "",
    /Unexpected end of JSON/i
  );

  const invalid = parseChurchDomainResponseText(200, true, "<html>nope");
  assert.equal(invalid.parseFailed, true);
  assert.equal(
    churchDomainRequestError(invalid, "Unable to update the domain."),
    "Unable to update the domain."
  );

  const htmlError = parseChurchDomainResponseText(500, false, "Internal Server Error");
  assert.equal(
    churchDomainRequestError(htmlError, "Unable to update the domain."),
    "Unable to update the domain."
  );

  const ok = parseChurchDomainResponseText(200, true, '{"domain":{"hostname":"revive-test.faithsouls.com"}}');
  const okPlan = churchDomainNotifyPlan(ok);
  assert.equal(okPlan.error, null);
  assert.equal(okPlan.success, true);
  assert.equal(okPlan.warning, null);

  const notices = [reservedPlan.error, reservedPlan.success, reservedPlan.warning].filter(Boolean);
  assert.equal(notices.length, 1);
});

test("provider DNS instructions for a platform subdomain never target apex or www", () => {
  assert.equal(dnsInstructionHost("revive-test.faithsouls.com"), "revive-test");
  assert.equal(dnsInstructionHost("faithsouls.com"), "@");
  const records = dnsRecordsFromProviderPayload("revive-test.faithsouls.com", {
    recommendedCNAME: [{ rank: 1, value: "cname.vercel-dns.com" }],
    recommendedIPv4: [{ rank: 1, value: "76.76.21.21" }],
  });
  assert.deepEqual(records, [
    { type: "CNAME", name: "revive-test", value: "cname.vercel-dns.com" },
  ]);
  assert.equal(
    records.some((row) => row.name === "@" || row.name === "www"),
    false
  );
});

test("apex DNS instructions use rank-1 CNAME and IPv4 arrays only", () => {
  const records = dnsRecordsFromProviderPayload("futureblock.in", {
    verification: [
      {
        type: "TXT",
        domain: "_vercel.futureblock.in",
        value: "vc-domain-verify=example",
      },
    ],
    recommendedCNAME: [
      { rank: 1, value: "258f424c10c625ef.vercel-dns-017.com." },
      { rank: 2, value: "cname.vercel-dns.com." },
    ],
    recommendedIPv4: [
      { rank: 1, value: ["216.198.79.1", "64.29.17.1"] },
      { rank: 2, value: ["76.76.21.21"] },
    ],
  });
  assert.deepEqual(
    records.filter((row) => row.type === "CNAME").map((row) => row.value),
    ["258f424c10c625ef.vercel-dns-017.com."]
  );
  assert.deepEqual(
    records.filter((row) => row.type === "A").map((row) => row.value).sort(),
    ["216.198.79.1", "64.29.17.1"]
  );
  assert.equal(records.filter((row) => row.type === "CNAME").every((row) => row.name === "www"), true);
  assert.equal(records.filter((row) => row.type === "A").every((row) => row.name === "@"), true);
});

test("dev simulated hostname uses Host and cannot follow x-forwarded-host", () => {
  assert.equal(
    requestHostnameFromHeaders({
      host: "revivechurch.test:3000",
      "x-forwarded-host": "emmanuelchurch.test",
    }),
    "revivechurch.test"
  );
  const mapping = devCustomDomainCacheMapping({
    hostname: "revivechurch.test",
    slug: "revive-church",
  });
  assert.equal(mapping.primaryHostname, null);
  assert.equal(
    primaryRedirectLocation(mapping, "revivechurch.test", "/", ""),
    null
  );
});

test("app.faithsouls.com is a platform host and cannot be a church domain", () => {
  assert.equal(isPlatformHostname("app.faithsouls.com"), true);
  assert.equal(isReservedHostname("app.faithsouls.com"), true);
  assert.equal(isPlatformHostname("faithsouls.com"), true);
  assert.equal(parseCustomerHostname("app.faithsouls.com").ok, false);
});

test("apex and www are a pair and the secondary redirects only to an active primary", () => {
  assert.equal(pairedHostname("gracechurch.com"), "www.gracechurch.com");
  assert.equal(pairedHostname("www.gracechurch.com"), "gracechurch.com");
  const secondary = {
    hostname: "www.gracechurch.com",
    slug: "grace",
    churchId: CHURCH_A,
    status: "active" as const,
    primaryHostname: "gracechurch.com",
  };
  assert.equal(
    primaryRedirectLocation(secondary, "www.gracechurch.com", "/visit", "?x=1"),
    "https://gracechurch.com/visit?x=1"
  );
  assert.equal(
    primaryRedirectLocation({ ...secondary, primaryHostname: null }, "www.gracechurch.com", "/", ""),
    null
  );
});

test("a public resolve payload can route without a church id", () => {
  const parsed = parseCachedDomainMapping(
    {
      hostname: "gracechurch.com",
      slug: "grace",
      status: "active",
      primaryHostname: "gracechurch.com",
    },
    "gracechurch.com"
  );
  assert.equal(parsed?.slug, "grace");
  assert.equal(parsed?.churchId, "");
  assert.equal(
    parseCachedDomainMapping(
      {
        hostname: "gracechurch.com",
        slug: "grace",
        churchId: "not-a-uuid",
        status: "active",
        primaryHostname: null,
      },
      "gracechurch.com"
    ),
    null
  );
});

test("a cache miss can use a validated fallback and an unknown host stays unmapped", () => {
  const active = {
    hostname: "gracechurch.com",
    slug: "grace",
    churchId: CHURCH_A,
    status: "active" as const,
    primaryHostname: "gracechurch.com",
  };
  assert.equal(chooseDomainMapping(null, active)?.slug, "grace");
  assert.equal(chooseDomainMapping(active, null)?.hostname, "gracechurch.com");
  assert.equal(chooseDomainMapping(null, null), null);
  assert.equal(parseCachedDomainMapping({ ...active, status: "ssl_pending" }, "gracechurch.com"), null);
});

