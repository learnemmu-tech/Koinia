import "server-only";

import { randomUUID } from "node:crypto";

import { auth } from "@clerk/nextjs/server";

import { clientIpFromHeaders as parseTrustedClientIp } from "./client-ip";
import {
  SECURITY_CORRELATION_ID_PATTERN,
  type SecuritySystemActor,
} from "./event-types";

export type SecurityRequestContext = {
  clerkId: string | null;
  correlationId: string;
  ipAddress: string | null;
  userAgent: string | null;
  occurredAt: Date;
};

/**
 * Trusted client IP. See `client-ip.ts` for proxy assumptions.
 * Body fields and arbitrary client headers are ignored.
 */
export function clientIpFromHeaders(headers: Headers): string | null {
  return parseTrustedClientIp(headers);
}

export function correlationIdFromHeaders(headers: Headers): string {
  const candidates = [
    headers.get("x-request-id"),
    headers.get("x-vercel-id"),
    headers.get("x-correlation-id"),
  ];
  for (const candidate of candidates) {
    const value = candidate?.trim() ?? "";
    if (SECURITY_CORRELATION_ID_PATTERN.test(value)) return value;
  }
  return randomUUID();
}

export function userAgentFromHeaders(headers: Headers): string | null {
  const value = headers.get("user-agent")?.trim() ?? "";
  if (!value) return null;
  return value.slice(0, 512);
}

export function createCorrelationId(): string {
  return randomUUID();
}

export async function clerkIdFromSession(): Promise<string | null> {
  try {
    const { userId } = await auth();
    return userId?.trim() || null;
  } catch {
    return null;
  }
}

export async function securityContextFromRequest(
  request?: Request | null
): Promise<SecurityRequestContext> {
  const headers = request?.headers;
  return {
    clerkId: await clerkIdFromSession(),
    correlationId: headers ? correlationIdFromHeaders(headers) : createCorrelationId(),
    ipAddress: headers ? clientIpFromHeaders(headers) : null,
    userAgent: headers ? userAgentFromHeaders(headers) : null,
    occurredAt: new Date(),
  };
}

export function systemSecurityContext(input?: {
  correlationId?: string | null;
  occurredAt?: Date;
}): SecurityRequestContext {
  const correlationId =
    input?.correlationId &&
    SECURITY_CORRELATION_ID_PATTERN.test(input.correlationId)
      ? input.correlationId
      : createCorrelationId();
  return {
    clerkId: null,
    correlationId,
    ipAddress: null,
    userAgent: null,
    occurredAt: input?.occurredAt ?? new Date(),
  };
}

export function webhookSecurityContext(input: {
  provider: SecuritySystemActor;
  correlationId?: string | null;
  request?: Request | null;
}): Promise<SecurityRequestContext> {
  void input.provider;
  if (input.request) return securityContextFromRequest(input.request);
  return Promise.resolve(
    systemSecurityContext({ correlationId: input.correlationId })
  );
}
