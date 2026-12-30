import type { SecurityEventSeverity } from "./event-types";

export const SECURITY_NOTIFICATION_CHANNELS = ["in_app", "email"] as const;
export type SecurityNotificationChannel =
  (typeof SECURITY_NOTIFICATION_CHANNELS)[number];

export const SECURITY_NOTIFICATION_AUDIENCES = [
  "church_admin",
  "billing_admin",
  "super_admin",
] as const;
export type SecurityNotificationAudience =
  (typeof SECURITY_NOTIFICATION_AUDIENCES)[number];

export const SECURITY_NOTIFICATION_STATUSES = [
  "pending",
  "processing",
  "delivered",
  "retryable_failure",
  "dead_letter",
] as const;
export type SecurityNotificationStatus =
  (typeof SECURITY_NOTIFICATION_STATUSES)[number];

export const OUTBOX_MAX_ATTEMPTS = 8;
export const OUTBOX_STALE_PROCESSING_MS = 5 * 60 * 1000;
export const OUTBOX_BATCH_SIZE = 25;
export const OUTBOX_BASE_BACKOFF_MS = 30_000;
export const OUTBOX_MAX_BACKOFF_MS = 60 * 60 * 1000;

const EXCLUDED_EVENT_PREFIXES = [
  "audit.notification.",
  "security.notification.",
];

const EXCLUDED_EVENT_TYPES = new Set([
  "subscription.checkout.initiated",
  "subscription.payment.verification_started",
  "subscription.webhook.processing_started",
  "subscription.webhook.processed",
  "subscription.webhook.duplicate_received",
  "donation.campaign.created",
  "donation.campaign.updated",
  "donation.campaign.published",
  "donation.campaign.unpublished",
  "donation.campaign.closed",
  "donation.campaign.deleted",
  "donation.campaign.methods_changed",
  "donation.receiving.declaration_submitted",
  "subscription.checkout.abandoned",
  "subscription.webhook.invalid_payload",
]);

const CHURCH_ADMIN_EVENTS = new Set([
  "donation.submitted",
  "donation.verified",
  "donation.rejected",
  "donation.amount_corrected",
  "donation.recorded_offline",
  "donation.bank_details.created",
  "donation.bank_details.updated",
  "donation.bank_details.deleted",
  "donation.upi.created",
  "donation.upi.updated",
  "donation.upi.deleted",
  "donation.qr.uploaded",
  "donation.qr.replaced",
  "donation.qr.deleted",
  "donation.receiving.authorization_granted",
  "donation.receiving.authorization_revoked",
  "donation.payment_method.enabled",
  "donation.payment_method.disabled",
  "donation.duplicate_reference_detected",
  "donation.invalid_reference_detected",
  "donation.already_reviewed_attempt",
  "donation.receiving.unauthorized",
  "donation.verification.unauthorized",
  "donation.campaign.unauthorized",
  "donation.receiving.invalid",
  "donation.receiving.change_requested",
  "donation.receiving.change_approved",
  "donation.receiving.change_rejected",
  "donation.receiving.change_executed",
  "donation.receiving.change_expired",
  "donation.receiving.single_admin_exception",
  "privilege.church_role.changed",
  "privilege.church_membership.removed",
]);

const CHURCH_ADMIN_SUBSCRIPTION_EVENTS = new Set([
  "subscription.activated",
  "subscription.renewed",
  "subscription.payment.failed",
  "subscription.entitlement.changed",
  "subscription.entitlement.suspended",
  "subscription.entitlement.restored",
]);

const BILLING_ADMIN_EVENTS = new Set([
  "subscription.checkout.created",
  "subscription.checkout.failed",
  "subscription.checkout.unknown_outcome",
  "subscription.activated",
  "subscription.renewed",
  "subscription.payment.failed",
  "subscription.payment.verified",
  "subscription.activation.rejected",
  "subscription.entitlement.changed",
  "subscription.entitlement.suspended",
  "subscription.entitlement.restored",
  "subscription.refund.created",
  "subscription.refund.processed",
  "subscription.refund.failed",
  "subscription.refund.speed_changed",
  "subscription.dispute.created",
  "subscription.dispute.under_review",
  "subscription.dispute.action_required",
  "subscription.dispute.won",
  "subscription.dispute.lost",
  "subscription.dispute.closed",
  "subscription.chargeback.detected",
  "subscription.reconciliation.mismatch",
  "subscription.plan_validation.failed",
  "subscription.amount_validation.failed",
  "subscription.repeated_failure_detected",
  "subscription.repeated_checkout_attempt",
]);

const SUPER_ADMIN_EVENTS = new Set([
  "subscription.cross_tenant_access_denied",
  "subscription.unauthorized_checkout_attempt",
  "subscription.verification.unauthorized",
  "subscription.verification.signature_failed",
  "subscription.webhook.signature_failed",
  "subscription.webhook.processing_failed",
  "subscription.webhook.state_mismatch",
  "subscription.reconciliation.mismatch",
  "subscription.dispute.created",
  "subscription.dispute.lost",
  "subscription.chargeback.detected",
  "subscription.entitlement.suspended",
  "subscription.refund.processed",
  "subscription.checkout.unknown_outcome",
  "donation.receiving.unauthorized",
  "donation.verification.unauthorized",
  "donation.duplicate_reference_detected",
  "audit.notification.dead_letter",
  "security.anomaly.detected",
  "security.incident.opened",
  "donation.receiving.change_self_approval_denied",
  "donation.receiving.single_admin_exception",
  "privilege.change.denied",
  "privilege.organization.suspended",
  "security.retention.connection_audit_overdue",
  "authentication.signup",
]);

export function isNotificationExcludedEvent(eventType: string): boolean {
  if (EXCLUDED_EVENT_TYPES.has(eventType)) return true;
  return EXCLUDED_EVENT_PREFIXES.some((prefix) => eventType.startsWith(prefix));
}

export function audiencesForSecurityEvent(input: {
  eventType: string;
  severity: SecurityEventSeverity | string;
  churchId?: string | null;
  organizationId?: string | null;
}): SecurityNotificationAudience[] {
  if (isNotificationExcludedEvent(input.eventType)) return [];

  const audiences: SecurityNotificationAudience[] = [];
  if (input.churchId && CHURCH_ADMIN_EVENTS.has(input.eventType)) {
    audiences.push("church_admin");
  }
  if (
    input.organizationId &&
    CHURCH_ADMIN_SUBSCRIPTION_EVENTS.has(input.eventType)
  ) {
    audiences.push("church_admin");
  }
  if (input.organizationId && BILLING_ADMIN_EVENTS.has(input.eventType)) {
    audiences.push("billing_admin");
  }
  const highOrCritical =
    input.severity === "high" || input.severity === "critical";
  if (
    highOrCritical &&
    (SUPER_ADMIN_EVENTS.has(input.eventType) ||
      input.severity === "critical")
  ) {
    audiences.push("super_admin");
  }
  return [...new Set(audiences)];
}

export function nextOutboxBackoffMs(attemptCount: number): number {
  const exponent = Math.max(0, attemptCount - 1);
  return Math.min(
    OUTBOX_BASE_BACKOFF_MS * 2 ** exponent,
    OUTBOX_MAX_BACKOFF_MS
  );
}

export function sanitizeOutboxError(message: string | null | undefined): string {
  const trimmed = (message ?? "delivery failed").trim() || "delivery failed";
  return trimmed
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]")
    .replace(/\b[\w.-]+@[\w.-]+\b/g, "[redacted]")
    .slice(0, 240);
}
