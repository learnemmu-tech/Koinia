export const SECURITY_EVENT_CATEGORIES = [
  "donation",
  "receiving_details",
  "subscription",
  "payment",
  "refund",
  "dispute",
  "authentication",
  "authorization",
  "admin",
  "storage",
  "webhook",
  "database",
  "audit",
  "infrastructure",
] as const;

export const SECURITY_EVENT_SEVERITIES = [
  "routine",
  "important",
  "high",
  "critical",
] as const;

export const SECURITY_EVENT_OUTCOMES = [
  "success",
  "denied",
  "failed",
  "detected",
] as const;

export const SECURITY_EVENT_ACTOR_KINDS = [
  "user",
  "system",
  "anonymous",
] as const;

export const SECURITY_SYSTEM_ACTORS = [
  "system.cron",
  "system.job",
  "webhook.razorpay",
  "webhook.stripe",
  "webhook.resend",
  "webhook.clerk",
] as const;

export type SecurityEventCategory = (typeof SECURITY_EVENT_CATEGORIES)[number];
export type SecurityEventSeverity = (typeof SECURITY_EVENT_SEVERITIES)[number];
export type SecurityEventOutcome = (typeof SECURITY_EVENT_OUTCOMES)[number];
export type SecurityEventActorKind = (typeof SECURITY_EVENT_ACTOR_KINDS)[number];
export type SecuritySystemActor = (typeof SECURITY_SYSTEM_ACTORS)[number];

export const SECURITY_EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_.-]{1,119}$/;
export const SECURITY_CORRELATION_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
export const SECURITY_SHA256_PATTERN = /^[a-f0-9]{64}$/;
export const SECURITY_METADATA_MAX_BYTES = 8192;
export const SECURITY_METADATA_MAX_DEPTH = 6;
export const SECURITY_METADATA_MAX_KEYS = 50;
export const SECURITY_METADATA_MAX_ARRAY = 50;
export const SECURITY_METADATA_MAX_STRING = 512;

const CATEGORY_SET = new Set<string>(SECURITY_EVENT_CATEGORIES);
const SEVERITY_SET = new Set<string>(SECURITY_EVENT_SEVERITIES);
const OUTCOME_SET = new Set<string>(SECURITY_EVENT_OUTCOMES);
const SYSTEM_ACTOR_SET = new Set<string>(SECURITY_SYSTEM_ACTORS);

export class SecurityEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecurityEventError";
  }
}

export function isSecurityEventCategory(
  value: unknown
): value is SecurityEventCategory {
  return typeof value === "string" && CATEGORY_SET.has(value);
}

export function isSecurityEventSeverity(
  value: unknown
): value is SecurityEventSeverity {
  return typeof value === "string" && SEVERITY_SET.has(value);
}

export function isSecurityEventOutcome(
  value: unknown
): value is SecurityEventOutcome {
  return typeof value === "string" && OUTCOME_SET.has(value);
}

export function isSecuritySystemActor(
  value: unknown
): value is SecuritySystemActor {
  return typeof value === "string" && SYSTEM_ACTOR_SET.has(value);
}

export function assertSecurityEventCategory(
  value: unknown
): SecurityEventCategory {
  if (!isSecurityEventCategory(value)) {
    throw new SecurityEventError("Invalid security event category.");
  }
  return value;
}

export function assertSecurityEventSeverity(
  value: unknown
): SecurityEventSeverity {
  if (!isSecurityEventSeverity(value)) {
    throw new SecurityEventError("Invalid security event severity.");
  }
  return value;
}

export function assertSecurityEventOutcome(value: unknown): SecurityEventOutcome {
  if (!isSecurityEventOutcome(value)) {
    throw new SecurityEventError("Invalid security event outcome.");
  }
  return value;
}

export function assertSecurityEventType(value: unknown): string {
  if (typeof value !== "string" || !SECURITY_EVENT_TYPE_PATTERN.test(value)) {
    throw new SecurityEventError("Invalid security event type.");
  }
  return value;
}

export function assertOptionalSha256(
  value: unknown,
  label: string
): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !SECURITY_SHA256_PATTERN.test(value)) {
    throw new SecurityEventError(`Invalid ${label}.`);
  }
  return value;
}

export function assertCorrelationId(value: unknown): string {
  if (typeof value !== "string" || !SECURITY_CORRELATION_ID_PATTERN.test(value)) {
    throw new SecurityEventError("Invalid correlation ID.");
  }
  return value;
}
