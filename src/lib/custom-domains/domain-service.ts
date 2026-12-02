import "server-only";

import { and, eq, ne } from "drizzle-orm";

import { db } from "@/db";
import { churchCustomDomains, churches, churchWebsites } from "@/db/schema";
import { isPostgresUuid } from "@/lib/postgres/uuid";
import { churchWebsitePath } from "@/lib/templates/paths";

import {
  deleteActiveCustomDomainCache,
  writeActiveCustomDomainCache,
} from "./domain-cache";
import {
  vercelDomainsConfigError,
  addProjectDomain,
  getProjectDomain,
  removeProjectDomain,
  verifyProjectDomain,
  type VercelDnsRecord,
} from "./vercel-domains";
import {
  canClaimHostname,
  domainOwnedByChurch,
  httpsStatusLabel,
  isRfc2606TestHostname,
  isRoutableCustomDomainStatus,
  mapProviderToUiStatus,
  nextDisconnectOutcome,
  pairedHostname,
  parseCachedDomainMapping,
  parseCustomerHostname,
  type CachedDomainMapping,
  type CustomDomainStatus,
} from "./hostname";

export type PublicCustomDomain = {
  id: string;
  hostname: string;
  isPrimary: boolean;
  status: CustomDomainStatus;
  verificationStatus: string;
  sslStatus: string;
  httpsStatusLabel: string;
  dnsRecords: VercelDnsRecord[];
  lastError: string | null;
  lastCheckedAt: string | null;
  verifiedAt: string | null;
  connectedAt: string | null;
};

function toPublic(row: typeof churchCustomDomains.$inferSelect): PublicCustomDomain {
  return {
    id: row.id,
    hostname: row.hostname,
    isPrimary: row.isPrimary,
    status: row.status as CustomDomainStatus,
    verificationStatus: row.verificationStatus,
    sslStatus: row.sslStatus,
    httpsStatusLabel: httpsStatusLabel(row.sslStatus),
    dnsRecords: row.dnsRecords ?? [],
    lastError: row.lastError,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    connectedAt: row.connectedAt?.toISOString() ?? null,
  };
}

async function churchRow(churchId: string) {
  if (!isPostgresUuid(churchId)) return null;
  const [row] = await db
    .select({
      id: churches.id,
      organizationId: churches.organizationId,
      slug: churches.slug,
      isActive: churches.isActive,
    })
    .from(churches)
    .where(eq(churches.id, churchId))
    .limit(1);
  return row ?? null;
}

async function activePrimaryHostname(churchId: string): Promise<string | null> {
  const [primary] = await db
    .select({ hostname: churchCustomDomains.hostname })
    .from(churchCustomDomains)
    .where(
      and(
        eq(churchCustomDomains.churchId, churchId),
        eq(churchCustomDomains.isPrimary, true),
        eq(churchCustomDomains.status, "active")
      )
    )
    .limit(1);
  return primary?.hostname ?? null;
}

function cachePayload(input: {
  churchId: string;
  hostname: string;
  slug: string;
  primaryHostname: string | null;
}): CachedDomainMapping | null {
  return parseCachedDomainMapping(
    {
      hostname: input.hostname,
      slug: input.slug,
      churchId: input.churchId,
      status: "active",
      primaryHostname: input.primaryHostname,
    },
    input.hostname
  );
}

async function syncRoutingCache(input: {
  churchId: string;
  hostname: string;
  slug: string;
  status: string;
  isPrimary: boolean;
}): Promise<{ ok: boolean }> {
  if (!isRoutableCustomDomainStatus(input.status)) {
    return deleteActiveCustomDomainCache(input.hostname);
  }
  const primaryHostname = await activePrimaryHostname(input.churchId);
  const payload = cachePayload({
    churchId: input.churchId,
    hostname: input.hostname,
    slug: input.slug,
    primaryHostname: primaryHostname ?? (input.isPrimary ? input.hostname : null),
  });
  if (!payload) return { ok: false };
  return writeActiveCustomDomainCache(payload);
}

async function applySnapshot(
  id: string,
  church: { id: string; slug: string; organizationId: string },
  hostname: string,
  snapshot: Awaited<ReturnType<typeof getProjectDomain>>,
  isPrimary: boolean,
  currentStatus?: string
) {
  if (currentStatus === "disconnecting") {
    const [row] = await db
      .select()
      .from(churchCustomDomains)
      .where(eq(churchCustomDomains.id, id))
      .limit(1);
    return row ? toPublic(row) : null;
  }

  const status = snapshot.error
    ? "error"
    : mapProviderToUiStatus({
        verified: snapshot.verified,
        misconfigured: snapshot.misconfigured,
        sslReady: snapshot.sslReady,
      });
  const now = new Date();
  const [updated] = await db
    .update(churchCustomDomains)
    .set({
      status,
      verificationStatus: snapshot.verified ? "verified" : "pending",
      sslStatus: snapshot.httpsStatus,
      verificationMethod: snapshot.verificationMethod ?? null,
      vercelName: snapshot.name,
      dnsRecords: snapshot.records,
      lastError: snapshot.error ?? snapshot.detail ?? null,
      verifiedAt: snapshot.verified ? now : null,
      connectedAt: status === "active" ? now : null,
      lastCheckedAt: now,
      updatedAt: now,
    })
    .where(eq(churchCustomDomains.id, id))
    .returning();

  const cache = await syncRoutingCache({
    churchId: church.id,
    hostname,
    slug: church.slug,
    status,
    isPrimary,
  });

  if (status === "active" && isPrimary) {
    await db
      .update(churchWebsites)
      .set({ canonicalUrl: `https://${hostname}`, updatedAt: now })
      .where(eq(churchWebsites.churchId, church.id));
  }

  if (!updated) return null;
  const publicRow = toPublic(updated);
  if (!cache.ok && status === "active") {
    publicRow.lastError =
      publicRow.lastError ??
      "Domain saved, but routing cache could not be updated. Visitors may not resolve this hostname until refresh succeeds.";
  }
  return publicRow;
}

export async function listChurchCustomDomains(churchId: string) {
  const rows = await db
    .select()
    .from(churchCustomDomains)
    .where(eq(churchCustomDomains.churchId, churchId));
  return rows.map(toPublic);
}

type AddChurchCustomDomainResult =
  | {
      ok: true;
      domain: PublicCustomDomain | null;
      existing: boolean;
      companionError?: string;
    }
  | { ok: false; error: string; status: number };

export async function addChurchCustomDomain(
  churchId: string,
  rawHostname: string,
  options?: { skipPair?: boolean }
): Promise<AddChurchCustomDomainResult> {
  const parsed = parseCustomerHostname(rawHostname);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, status: 400 };
  if (isRfc2606TestHostname(parsed.hostname)) {
    return {
      ok: false as const,
      error:
        ".test hostnames are for local development routing only and cannot be connected as a church domain.",
      status: 400,
    };
  }

  const church = await churchRow(churchId);
  if (!church?.isActive) return { ok: false as const, error: "Church not found.", status: 404 };

  const providerConfigError = vercelDomainsConfigError();
  if (providerConfigError) {
    return {
      ok: false as const,
      error: providerConfigError,
      status: 503,
    };
  }

  const [existing] = await db
    .select()
    .from(churchCustomDomains)
    .where(eq(churchCustomDomains.hostname, parsed.hostname))
    .limit(1);

  const claim = canClaimHostname({
    existingChurchId: existing?.churchId ?? null,
    requesterChurchId: churchId,
    existingStatus: existing?.status ?? null,
  });
  if (!claim.ok) {
    return { ok: false as const, error: claim.error, status: 409 };
  }

  if (existing && existing.churchId === churchId) {
    const snapshot = await getProjectDomain(parsed.hostname);
    const publicRow = await applySnapshot(
      existing.id,
      church,
      parsed.hostname,
      snapshot,
      existing.isPrimary,
      existing.status
    );
    return { ok: true as const, domain: publicRow, existing: true };
  }

  const added = await addProjectDomain(parsed.hostname);
  if (added.kind === "conflict") {
    return {
      ok: false as const,
      error:
        "This domain is already attached to hosting. It cannot be claimed without a fresh registration and verification. If you previously connected it, finish disconnecting first.",
      status: 409,
    };
  }
  if (added.kind === "error" && added.snapshot.records.length === 0 && !added.snapshot.verified) {
    return { ok: false as const, error: added.snapshot.error ?? "Unable to register the domain.", status: 502 };
  }

  const refreshed = await getProjectDomain(parsed.hostname);
  const snapshot =
    refreshed.records.length > 0 || refreshed.verified || !refreshed.error
      ? refreshed
      : added.snapshot;
  const current = await listChurchCustomDomains(churchId);
  const makePrimary = current.length === 0;

  try {
    const [inserted] = await db
      .insert(churchCustomDomains)
      .values({
        churchId,
        organizationId: church.organizationId,
        hostname: parsed.hostname,
        isPrimary: makePrimary,
        status: mapProviderToUiStatus(snapshot),
        verificationStatus: snapshot.verified ? "verified" : "pending",
        sslStatus: snapshot.httpsStatus,
        verificationMethod: snapshot.verificationMethod,
        vercelName: snapshot.name,
        dnsRecords: snapshot.records,
        lastError: snapshot.error ?? snapshot.detail ?? null,
        lastCheckedAt: new Date(),
      })
      .returning();
    if (!inserted) {
      await removeProjectDomain(parsed.hostname);
      return { ok: false as const, error: "Unable to save the domain.", status: 500 };
    }
    const publicRow = await applySnapshot(
      inserted.id,
      church,
      parsed.hostname,
      snapshot,
      inserted.isPrimary
    );
    let companionError: string | undefined;
    if (!options?.skipPair) {
      const sibling = pairedHostname(parsed.hostname);
      const siblingResult = await addChurchCustomDomain(churchId, sibling, { skipPair: true });
      if (!siblingResult.ok) companionError = siblingResult.error;
    }
    return { ok: true as const, domain: publicRow, existing: false, companionError };
  } catch {
    await removeProjectDomain(parsed.hostname);
    return { ok: false as const, error: "Unable to save the domain.", status: 500 };
  }
}

export async function refreshChurchCustomDomain(churchId: string, domainId: string) {
  const church = await churchRow(churchId);
  if (!church) return { ok: false as const, error: "Church not found.", status: 404 };
  const [row] = await db
    .select()
    .from(churchCustomDomains)
    .where(
      and(eq(churchCustomDomains.id, domainId), eq(churchCustomDomains.churchId, churchId))
    )
    .limit(1);
  if (!row) return { ok: false as const, error: "Domain not found.", status: 404 };
  if (!domainOwnedByChurch(row.churchId, churchId)) {
    return { ok: false as const, error: "Forbidden", status: 403 };
  }
  const snapshot = await getProjectDomain(row.hostname);
  const domain = await applySnapshot(
    row.id,
    church,
    row.hostname,
    snapshot,
    row.isPrimary,
    row.status
  );
  return { ok: true as const, domain };
}

export async function verifyChurchCustomDomain(churchId: string, domainId: string) {
  const church = await churchRow(churchId);
  if (!church) return { ok: false as const, error: "Church not found.", status: 404 };
  const [row] = await db
    .select()
    .from(churchCustomDomains)
    .where(
      and(eq(churchCustomDomains.id, domainId), eq(churchCustomDomains.churchId, churchId))
    )
    .limit(1);
  if (!row) return { ok: false as const, error: "Domain not found.", status: 404 };
  if (row.status === "disconnecting") {
    return {
      ok: false as const,
      error: "This domain is disconnecting and cannot be verified.",
      status: 409,
    };
  }
  const snapshot = await verifyProjectDomain(row.hostname);
  const domain = await applySnapshot(row.id, church, row.hostname, snapshot, row.isPrimary, row.status);
  return { ok: true as const, domain };
}

export async function setPrimaryChurchCustomDomain(churchId: string, domainId: string) {
  const church = await churchRow(churchId);
  if (!church) return { ok: false as const, error: "Church not found.", status: 404 };
  const [row] = await db
    .select()
    .from(churchCustomDomains)
    .where(
      and(eq(churchCustomDomains.id, domainId), eq(churchCustomDomains.churchId, churchId))
    )
    .limit(1);
  if (!row) return { ok: false as const, error: "Domain not found.", status: 404 };
  if (row.status !== "active") {
    return {
      ok: false as const,
      error: "Only an active domain can be set as primary.",
      status: 400,
    };
  }

  await db
    .update(churchCustomDomains)
    .set({ isPrimary: false, updatedAt: new Date() })
    .where(
      and(
        eq(churchCustomDomains.churchId, churchId),
        ne(churchCustomDomains.id, domainId)
      )
    );
  await db
    .update(churchCustomDomains)
    .set({ isPrimary: true, updatedAt: new Date() })
    .where(eq(churchCustomDomains.id, domainId));

  await db
    .update(churchWebsites)
    .set({ canonicalUrl: `https://${row.hostname}`, updatedAt: new Date() })
    .where(eq(churchWebsites.churchId, churchId));

  const domains = await listChurchCustomDomains(churchId);
  let cacheOk = true;
  for (const domain of domains) {
    const result = await syncRoutingCache({
      churchId,
      hostname: domain.hostname,
      slug: church.slug,
      status: domain.status,
      isPrimary: domain.id === domainId,
    });
    if (!result.ok) cacheOk = false;
  }
  if (!cacheOk) {
    return {
      ok: false as const,
      error:
        "Primary domain was saved, but routing cache could not be fully refreshed. Retry in a minute.",
      status: 503,
    };
  }
  return { ok: true as const, domains };
}

export async function disconnectChurchCustomDomain(churchId: string, domainId: string) {
  const church = await churchRow(churchId);
  if (!church) return { ok: false as const, error: "Church not found.", status: 404 };
  const [row] = await db
    .select()
    .from(churchCustomDomains)
    .where(
      and(eq(churchCustomDomains.id, domainId), eq(churchCustomDomains.churchId, churchId))
    )
    .limit(1);
  if (!row) return { ok: false as const, error: "Domain not found.", status: 404 };

  await db
    .update(churchCustomDomains)
    .set({
      status: "disconnecting",
      isPrimary: false,
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(churchCustomDomains.id, domainId));

  const cache = await deleteActiveCustomDomainCache(row.hostname);
  const removed = cache.ok
    ? await removeProjectDomain(row.hostname)
    : { ok: false, error: "Routing cache could not be revoked." };

  const outcome = nextDisconnectOutcome({
    cacheInvalidated: cache.ok,
    vercelRemoved: removed.ok,
  });

  if (outcome !== "complete") {
    const message =
      outcome === "cache_failed"
        ? "Could not revoke routing cache. The hostname stays reserved. Retry disconnect."
        : removed.error ??
          "Could not remove the domain from hosting. The hostname stays reserved. Retry disconnect.";
    await db
      .update(churchCustomDomains)
      .set({
        status: "disconnecting",
        lastError: message,
        updatedAt: new Date(),
      })
      .where(eq(churchCustomDomains.id, domainId));
    return { ok: false as const, error: message, status: 502 };
  }

  await db.delete(churchCustomDomains).where(eq(churchCustomDomains.id, domainId));

  if (row.isPrimary) {
    await db
      .update(churchWebsites)
      .set({
        canonicalUrl: churchWebsitePath(church.slug),
        updatedAt: new Date(),
      })
      .where(eq(churchWebsites.churchId, churchId));
  }

  return { ok: true as const };
}

export async function findActiveDomainByHostname(hostname: string) {
  const [row] = await db
    .select({
      hostname: churchCustomDomains.hostname,
      churchId: churchCustomDomains.churchId,
      status: churchCustomDomains.status,
      isPrimary: churchCustomDomains.isPrimary,
      slug: churches.slug,
    })
    .from(churchCustomDomains)
    .innerJoin(churches, eq(churches.id, churchCustomDomains.churchId))
    .where(eq(churchCustomDomains.hostname, hostname))
    .limit(1);
  if (!row || row.status !== "active") return null;
  const primaryHostname = await activePrimaryHostname(row.churchId);
  return { ...row, primaryHostname };
}
