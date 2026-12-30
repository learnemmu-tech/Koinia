export const STEP_UP_MAX_AGE_MINUTES = 10;

export type FactorVerificationAge = readonly [number, number];

export type StepUpPolicy = "admin_sensitive" | "super_admin_mfa";

export type StepUpDecision =
  | { ok: true; firstFactorAge: number; secondFactorAge: number }
  | {
      ok: false;
      reason:
        | "missing_assurance"
        | "invalid_assurance"
        | "reverification_required"
        | "mfa_required"
        | "mfa_reverification_required";
      message: string;
    };

function isAge(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && (value === -1 || value >= 0);
}

export function parseFactorVerificationAge(
  value: unknown
): FactorVerificationAge | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const first = value[0];
  const second = value[1];
  if (!isAge(first) || !isAge(second)) return null;
  return [first, second];
}

export function readFactorVerificationAge(input: {
  factorVerificationAge?: unknown;
  sessionClaims?: unknown;
}): FactorVerificationAge | null {
  const direct = parseFactorVerificationAge(input.factorVerificationAge);
  if (direct) return direct;
  if (!input.sessionClaims || typeof input.sessionClaims !== "object") return null;
  const claims = input.sessionClaims as Record<string, unknown>;
  return (
    parseFactorVerificationAge(claims.factorVerificationAge) ??
    parseFactorVerificationAge(claims.fva)
  );
}

export function evaluateStepUp(input: {
  factorVerificationAge: FactorVerificationAge | null;
  policy: StepUpPolicy;
  maxAgeMinutes?: number;
  clientMfaVerified?: unknown;
}): StepUpDecision {
  void input.clientMfaVerified;
  const maxAge = input.maxAgeMinutes ?? STEP_UP_MAX_AGE_MINUTES;
  const ages = input.factorVerificationAge;
  if (!ages) {
    return {
      ok: false,
      reason: "missing_assurance",
      message:
        "Additional authentication is required. Sign in again and confirm your identity before retrying this action.",
    };
  }

  const [firstFactorAge, secondFactorAge] = ages;
  if (input.policy === "super_admin_mfa") {
    if (secondFactorAge < 0) {
      return {
        ok: false,
        reason: "mfa_required",
        message:
          "Super Admin actions require multi-factor authentication. Enable MFA on your account, then verify a second factor.",
      };
    }
    if (secondFactorAge > maxAge) {
      return {
        ok: false,
        reason: "mfa_reverification_required",
        message:
          "Confirm your second authentication factor again before performing this Super Admin action.",
      };
    }
    return { ok: true, firstFactorAge, secondFactorAge };
  }

  if (firstFactorAge < 0 || firstFactorAge > maxAge) {
    return {
      ok: false,
      reason: "reverification_required",
      message:
        "Confirm your identity again before changing sensitive church or organization settings.",
    };
  }
  if (secondFactorAge >= 0 && secondFactorAge > maxAge) {
    return {
      ok: false,
      reason: "mfa_reverification_required",
      message:
        "Confirm your second authentication factor again before changing sensitive settings.",
    };
  }
  return { ok: true, firstFactorAge, secondFactorAge };
}

export function stepUpRequiresClerkPrompt(
  reason: Extract<StepUpDecision, { ok: false }>["reason"]
): boolean {
  return (
    reason === "reverification_required" ||
    reason === "mfa_reverification_required" ||
    reason === "missing_assurance"
  );
}
