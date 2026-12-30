import "server-only";

import { auth } from "@clerk/nextjs/server";

import { db } from "@/db";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import {
  AuthContextConflictError,
  resolveRequestIdentity,
} from "@/lib/auth/request-identity";

import { recordSecurityEventBestEffort } from "./record-event";
import {
  evaluateStepUp,
  readFactorVerificationAge,
  type FactorVerificationAge,
  type StepUpDecision,
  type StepUpPolicy,
} from "./step-up-policy";

export class StepUpRequiredError extends Error {
  readonly reason: Extract<StepUpDecision, { ok: false }>["reason"];

  constructor(decision: Extract<StepUpDecision, { ok: false }>) {
    super(decision.message);
    this.name = "StepUpRequiredError";
    this.reason = decision.reason;
  }
}

export async function readCurrentFactorVerificationAge(): Promise<FactorVerificationAge | null> {
  const session = await auth();
  return readFactorVerificationAge({
    factorVerificationAge:
      "factorVerificationAge" in session
        ? (session as { factorVerificationAge?: unknown }).factorVerificationAge
        : undefined,
    sessionClaims: session.sessionClaims,
  });
}

export async function readRequestFactorVerificationAge(
  request: Request
): Promise<FactorVerificationAge | null> {
  try {
    const identity = await resolveRequestIdentity(request);
    return identity?.factorVerificationAge ?? null;
  } catch (error) {
    if (error instanceof AuthContextConflictError) return null;
    return null;
  }
}

export async function requireServerStepUp(input: {
  clerkId: string;
  policy?: StepUpPolicy;
  operation: string;
  organizationId?: string | null;
  churchId?: string | null;
  factorVerificationAge?: FactorVerificationAge | null;
  clientMfaVerified?: unknown;
}): Promise<Extract<StepUpDecision, { ok: true }>> {
  const appUser = await getAppUserByClerkId(input.clerkId);
  const policy =
    input.policy ??
    (appUser && isPlatformSuperAdmin(appUser.platformRole)
      ? "super_admin_mfa"
      : "admin_sensitive");
  const session = await auth().catch(() => ({ userId: null as string | null }));
  if (session.userId && session.userId !== input.clerkId) {
    throw new StepUpRequiredError({
      ok: false,
      reason: "invalid_assurance",
      message:
        "Additional authentication is required. Sign in again and confirm your identity before retrying this action.",
    });
  }
  const ages =
    input.factorVerificationAge === undefined
      ? await readCurrentFactorVerificationAge()
      : input.factorVerificationAge;
  const decision = evaluateStepUp({
    factorVerificationAge: ages,
    policy,
    clientMfaVerified: input.clientMfaVerified,
  });

  await recordSecurityEventBestEffort(db, {
    eventType: decision.ok
      ? "authentication.step_up.succeeded"
      : "authentication.step_up.failed",
    category: "authentication",
    severity: decision.ok ? "routine" : "important",
    outcome: decision.ok ? "success" : "failed",
    actor: { source: "authenticated", clerkId: input.clerkId },
    organizationId: input.organizationId,
    churchId: input.churchId,
    entityType: "step_up",
    entityId: input.operation,
    metadata: {
      operation: input.operation,
      policy,
      reason: decision.ok ? "verified" : decision.reason,
      firstFactorAge: ages?.[0] ?? null,
      secondFactorAge: ages?.[1] ?? null,
    },
  });

  if (!decision.ok) {
    throw new StepUpRequiredError(decision);
  }
  return decision;
}
