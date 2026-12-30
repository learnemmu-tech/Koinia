import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { clientIpFromHeaders, clientIpFromRequest } from "@/lib/security/client-ip";
import { recordSecurityEventBestEffort } from "@/lib/security/record-event";

export const SIGNUP_IP_RETENTION = {
  signupIp: "account_lifetime",
  connectionAuditsDays: 90,
  signupSecurityEvents: "indefinite_security_record",
} as const;

type SignupUser = {
  id: string;
  clerkId: string | null;
};

async function persistInitialSignupIp(userId: string, ipAddress: string | null) {
  const capturedAt = new Date();
  const [updated] = await db
    .update(users)
    .set({
      signupIp: ipAddress,
      signupIpCapturedAt: capturedAt,
    })
    .where(and(eq(users.id, userId), isNull(users.signupIpCapturedAt)))
    .returning({
      id: users.id,
      signupIp: users.signupIp,
      signupIpCapturedAt: users.signupIpCapturedAt,
    });
  return updated ?? null;
}

async function fillMissingSignupIp(userId: string, ipAddress: string) {
  const [updated] = await db
    .update(users)
    .set({ signupIp: ipAddress })
    .where(and(eq(users.id, userId), isNull(users.signupIp)))
    .returning({
      id: users.id,
      signupIp: users.signupIp,
      signupIpCapturedAt: users.signupIpCapturedAt,
    });
  return updated ?? null;
}

/**
 * Records the original signup IP once. Later sign-ins never overwrite an
 * existing address. If the first observation had no trusted IP, a later
 * trusted observation may fill `signup_ip` without changing the original
 * `signup_ip_captured_at` timestamp.
 *
 * Policy if persistence fails: keep the created account, log the failure,
 * and record a failed signup security event when possible.
 */
export async function captureSignupIp(input: {
  user: SignupUser;
  created?: boolean;
  request?: Request | null;
  headers?: Headers | null;
  ipAddress?: string | null;
}): Promise<void> {
  const ipAddress =
    input.ipAddress ??
    (input.request
      ? clientIpFromRequest(input.request)
      : input.headers
        ? clientIpFromHeaders(input.headers)
        : null);

  try {
    const [current] = await db
      .select({
        signupIp: users.signupIp,
        signupIpCapturedAt: users.signupIpCapturedAt,
      })
      .from(users)
      .where(eq(users.id, input.user.id))
      .limit(1);
    if (!current) return;
    if (current.signupIp) return;

    if (!current.signupIpCapturedAt) {
      const stored = await persistInitialSignupIp(input.user.id, ipAddress);
      if (!stored) return;
      await recordSecurityEventBestEffort(db, {
        eventType: "authentication.signup",
        category: "authentication",
        severity: "important",
        outcome: "success",
        actor: input.user.clerkId
          ? { source: "authenticated", clerkId: input.user.clerkId }
          : { source: "anonymous" },
        entityType: "user",
        entityId: input.user.id,
        metadata: {
          ipCaptured: Boolean(ipAddress),
        },
        context: { ipAddress },
      });
      return;
    }

    if (!ipAddress) return;
    await fillMissingSignupIp(input.user.id, ipAddress);
  } catch (error) {
    console.error("[signup-ip] persistence failed", {
      userId: input.user.id,
      message: error instanceof Error ? error.message : "unknown",
    });
    await recordSecurityEventBestEffort(db, {
      eventType: "authentication.signup",
      category: "authentication",
      severity: "high",
      outcome: "failed",
      actor: input.user.clerkId
        ? { source: "authenticated", clerkId: input.user.clerkId }
        : { source: "anonymous" },
      entityType: "user",
      entityId: input.user.id,
      metadata: { reason: "signup_ip_persist_failed" },
      context: { ipAddress },
    });
  }
}
