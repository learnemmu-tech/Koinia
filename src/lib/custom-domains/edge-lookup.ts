import { parseCachedDomainMapping, type CachedDomainMapping } from "./hostname";

export type ActiveDomainMapping = CachedDomainMapping;

const CACHE_PREFIX = "fch-cdomain:";

export function customDomainCacheKey(hostname: string): string {
  return `${CACHE_PREFIX}${hostname.toLowerCase()}`;
}

export async function lookupActiveCustomDomain(
  hostname: string
): Promise<ActiveDomainMapping | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;

  try {
    const response = await fetch(
      `${url.replace(/\/$/, "")}/get/${encodeURIComponent(customDomainCacheKey(hostname))}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { result?: string | null };
    if (!body.result) return null;
    const parsed: unknown = JSON.parse(body.result);
    return parseCachedDomainMapping(parsed, hostname);
  } catch {
    return null;
  }
}
