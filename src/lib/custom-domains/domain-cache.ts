import "server-only";

import {
  cacheSetCommand,
  parseCachedDomainMapping,
  type CachedDomainMapping,
} from "./hostname";
import { customDomainCacheKey } from "./edge-lookup";

async function redisCommand(command: unknown[]): Promise<{ ok: boolean; result?: unknown }> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return { ok: false };
  try {
    const response = await fetch(url.replace(/\/$/, ""), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(command),
      cache: "no-store",
    });
    if (!response.ok) return { ok: false };
    const body = (await response.json().catch(() => ({}))) as { result?: unknown };
    return { ok: true, result: body.result };
  } catch {
    return { ok: false };
  }
}

export function redisRoutingConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
}

export async function writeActiveCustomDomainCache(
  mapping: CachedDomainMapping
): Promise<{ ok: boolean }> {
  const validated = parseCachedDomainMapping(mapping, mapping.hostname);
  if (!validated) return { ok: false };
  if (!redisRoutingConfigured()) return { ok: false };
  const result = await redisCommand(
    cacheSetCommand(validated.hostname, JSON.stringify(validated))
  );
  return { ok: result.ok };
}

export async function deleteActiveCustomDomainCache(
  hostname: string
): Promise<{ ok: boolean }> {
  if (!redisRoutingConfigured()) {
    return { ok: true };
  }
  const result = await redisCommand(["DEL", customDomainCacheKey(hostname)]);
  return { ok: result.ok };
}
