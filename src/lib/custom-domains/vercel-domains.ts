import "server-only";

import {
  dnsRecordsFromProviderPayload,
  domainReadinessDetail,
  httpsStatusFromProvider,
  interpretAddProjectDomainHttp,
  issuedCertificateCoversHostname,
  vercelDomainsMissingConfigMessage,
} from "./hostname";
import { probeHostnameTls, sslReadyFromEvidence } from "./tls-readiness";

export type VercelDnsRecord = {
  type: string;
  name: string;
  value: string;
  ttl?: number | null;
};

export type VercelDomainSnapshot = {
  name: string;
  verified: boolean;
  misconfigured: boolean;
  sslReady: boolean;
  httpsStatus: "pending" | "ready" | "unknown";
  verificationMethod?: string;
  records: VercelDnsRecord[];
  error?: string;
  detail?: string | null;
  conflict?: boolean;
};

export type AddProjectDomainResult = {
  kind: "created" | "conflict" | "error";
  snapshot: VercelDomainSnapshot;
};

type VercelErrorBody = {
  error?: { message?: string; code?: string };
};

function teamQuery(): string {
  const teamId = process.env.VERCEL_TEAM_ID?.trim();
  return teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
}

function teamAndProjectQuery(): string {
  const teamId = process.env.VERCEL_TEAM_ID?.trim();
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  const params = new URLSearchParams();
  if (teamId) params.set("teamId", teamId);
  if (projectId) params.set("projectId", projectId);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function isVercelDomainsConfigured(): boolean {
  return Boolean(
    process.env.VERCEL_TOKEN?.trim() && process.env.VERCEL_PROJECT_ID?.trim()
  );
}

export function vercelDomainsConfigError(): string | null {
  return vercelDomainsMissingConfigMessage({
    token: process.env.VERCEL_TOKEN,
    projectId: process.env.VERCEL_PROJECT_ID,
    nodeEnv: process.env.NODE_ENV,
  });
}

function sanitizeProviderError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("already in use") || lower.includes("already exists")) {
    return "This domain is already connected to another project.";
  }
  if (lower.includes("forbidden") || lower.includes("not allowed")) {
    return "FaithSouls could not attach this domain. Check Vercel project permissions.";
  }
  if (lower.includes("not found")) {
    return "Vercel does not recognize this domain yet.";
  }
  return "The domain provider could not complete this request.";
}

async function vercelFetch(
  path: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; json: unknown }> {
  const token = process.env.VERCEL_TOKEN?.trim();
  if (!token) {
    return { ok: false, status: 503, json: { error: { message: "Vercel is not configured." } } };
  }
  const response = await fetch(`https://api.vercel.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const json = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, json };
}

function recordsFromDomainPayload(
  hostname: string,
  payload: Record<string, unknown>
): VercelDnsRecord[] {
  return dnsRecordsFromProviderPayload(hostname, payload);
}

export async function addProjectDomain(hostname: string): Promise<AddProjectDomainResult> {
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  if (!projectId) {
    return {
      kind: "error",
      snapshot: emptySnapshot(hostname, "Vercel is not configured."),
    };
  }
  const result = await vercelFetch(
    `/v10/projects/${encodeURIComponent(projectId)}/domains${teamQuery()}`,
    { method: "POST", body: JSON.stringify({ name: hostname }) }
  );
  const payload = (result.json ?? {}) as Record<string, unknown> & VercelErrorBody;
  const kind = interpretAddProjectDomainHttp(result.status);
  if (kind === "conflict") {
    return {
      kind: "conflict",
      snapshot: {
        ...emptySnapshot(
          hostname,
          "This domain is already attached to the hosting project. FaithSouls cannot activate it for a church until ownership is verified through a new registration."
        ),
        conflict: true,
      },
    };
  }
  if (kind === "error") {
    return {
      kind: "error",
      snapshot: emptySnapshot(
        hostname,
        sanitizeProviderError(payload.error?.message ?? "Unable to register the domain.")
      ),
    };
  }
  return { kind: "created", snapshot: snapshotFromPayload(hostname, payload, false) };
}

export async function getProjectDomain(hostname: string): Promise<VercelDomainSnapshot> {
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  if (!projectId) {
    return emptySnapshot(hostname, "Vercel is not configured.");
  }
  const [domainResult, configResult] = await Promise.all([
    vercelFetch(
      `/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(hostname)}${teamQuery()}`
    ),
    vercelFetch(`/v6/domains/${encodeURIComponent(hostname)}/config${teamAndProjectQuery()}`),
  ]);

  const domainPayload = (domainResult.json ?? {}) as Record<string, unknown> & VercelErrorBody;
  const configPayload = (configResult.json ?? {}) as Record<string, unknown> & VercelErrorBody;
  if (!domainResult.ok && domainResult.status !== 409) {
    return emptySnapshot(
      hostname,
      sanitizeProviderError(domainPayload.error?.message ?? "Unable to read domain status.")
    );
  }

  const merged: Record<string, unknown> = {
    ...domainPayload,
    ...configPayload,
    verification: domainPayload.verification ?? configPayload.verification,
  };
  const verified = merged.verified === true;
  const misconfigured = merged.misconfigured === true;
  const attached = domainResult.ok || domainResult.status === 409;
  const certResult = await vercelFetch(`/v8/certs${teamQuery()}`);
  const certPayload = (certResult.json ?? {}) as { certs?: unknown };
  const issuedCertMatch =
    certResult.ok && issuedCertificateCoversHostname(certPayload.certs, hostname);
  let probe = null;
  if (attached && verified && !misconfigured && !issuedCertMatch) {
    try {
      probe = await probeHostnameTls(hostname);
    } catch {
      probe = { authorized: false, authorizationError: "unavailable" };
    }
  }
  const sslReady = sslReadyFromEvidence({ attached, issuedCertMatch, probe });
  return snapshotFromPayload(hostname, merged, sslReady);
}

export async function verifyProjectDomain(hostname: string): Promise<VercelDomainSnapshot> {
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  if (!projectId) {
    return emptySnapshot(hostname, "Vercel is not configured.");
  }
  const result = await vercelFetch(
    `/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(hostname)}/verify${teamQuery()}`,
    { method: "POST" }
  );
  const payload = (result.json ?? {}) as Record<string, unknown> & VercelErrorBody;
  if (!result.ok) {
    const current = await getProjectDomain(hostname);
    current.error =
      current.error ??
      sanitizeProviderError(payload.error?.message ?? "Verification is not complete yet.");
    return current;
  }
  return getProjectDomain(hostname);
}

export async function removeProjectDomain(hostname: string): Promise<{ ok: boolean; error?: string }> {
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  if (!projectId) return { ok: false, error: "Vercel is not configured." };
  const result = await vercelFetch(
    `/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(hostname)}${teamQuery()}`,
    { method: "DELETE" }
  );
  if (result.ok || result.status === 404) return { ok: true };
  const payload = result.json as VercelErrorBody;
  return {
    ok: false,
    error: sanitizeProviderError(payload.error?.message ?? "Unable to remove the domain."),
  };
}

function emptySnapshot(name: string, error: string): VercelDomainSnapshot {
  return {
    name,
    verified: false,
    misconfigured: true,
    sslReady: false,
    httpsStatus: "pending",
    records: [],
    error,
  };
}

function snapshotFromPayload(
  hostname: string,
  payload: Record<string, unknown>,
  sslReady: boolean
): VercelDomainSnapshot {
  const verified = payload.verified === true;
  const misconfigured = payload.misconfigured === true;
  const records = recordsFromDomainPayload(hostname, payload);
  const verification = Array.isArray(payload.verification)
    ? payload.verification[0]
    : null;
  const verificationReason =
    verification && typeof verification === "object"
      ? String((verification as { reason?: string }).reason ?? "")
      : "";
  const method =
    verification && typeof verification === "object"
      ? String((verification as { type?: string }).type ?? "")
      : undefined;

  return {
    name: String(payload.name ?? hostname),
    verified,
    misconfigured,
    httpsStatus: httpsStatusFromProvider({
      verified,
      misconfigured,
      sslReady,
    }),
    sslReady,
    verificationMethod: method || undefined,
    records,
    detail: domainReadinessDetail({
      verified,
      misconfigured,
      sslReady,
      verificationReason,
    }),
  };
}
