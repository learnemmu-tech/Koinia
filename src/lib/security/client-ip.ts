import { isIP } from "node:net";

/**
 * Trusted-proxy assumptions for FaithSouls:
 *
 * - On Vercel (`process.env.VERCEL` is set), the platform overwrites
 *   `x-vercel-forwarded-for` and `x-real-ip`. Those headers are trusted.
 *   The first hop of `x-forwarded-for` is used only after those two.
 * - On any other host, forwarding headers are ignored unless an operator
 *   sets `FAITHSOULS_TRUST_PROXY_HEADERS=1` behind a reverse proxy that
 *   overwrites those headers. Local development does not trust them.
 * - Request bodies, query strings, and arbitrary client headers are never
 *   used as an IP source.
 */

const IPV4_MAPPED = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

export function forwardingHeadersTrusted(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (env.VERCEL) return true;
  return env.FAITHSOULS_TRUST_PROXY_HEADERS === "1";
}

export function parseClientIp(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed.length > 64) return null;
  const mapped = trimmed.match(IPV4_MAPPED);
  if (mapped?.[1] && isIP(mapped[1]) === 4) {
    return mapped[1];
  }
  const version = isIP(trimmed);
  if (version === 4 || version === 6) return trimmed;
  return null;
}

function firstHop(value: string | null): string | null {
  const hop = value?.split(",")[0]?.trim() ?? "";
  return parseClientIp(hop);
}

export function clientIpFromHeaders(
  headers: Headers,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  if (!forwardingHeadersTrusted(env)) return null;
  return (
    firstHop(headers.get("x-vercel-forwarded-for")) ??
    firstHop(headers.get("x-real-ip")) ??
    firstHop(headers.get("x-forwarded-for"))
  );
}

export function clientIpFromRequest(
  request: Request,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  return clientIpFromHeaders(request.headers, env);
}
