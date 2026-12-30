export type AnomalyGroupBy = "actor" | "church" | "organization" | "global";

export type AnomalyRule = {
  id: string;
  eventTypes: readonly string[];
  outcomes?: readonly string[];
  windowMinutes: number;
  threshold: number;
  severity: "high" | "critical";
  groupBy: AnomalyGroupBy;
  description: string;
};

export const ANOMALY_RULES: readonly AnomalyRule[] = [
  {
    id: "failed_step_up",
    eventTypes: ["authentication.step_up.failed"],
    outcomes: ["failed"],
    windowMinutes: 15,
    threshold: 5,
    severity: "high",
    groupBy: "actor",
    description: "Repeated failed step-up attempts",
  },
  {
    id: "denied_cross_tenant",
    eventTypes: [
      "donation.receiving.unauthorized",
      "donation.verification.unauthorized",
      "donation.campaign.unauthorized",
      "subscription.cross_tenant_access_denied",
      "privilege.change.denied",
    ],
    outcomes: ["denied"],
    windowMinutes: 15,
    threshold: 5,
    severity: "high",
    groupBy: "actor",
    description: "Repeated denied cross-tenant or privilege attempts",
  },
  {
    id: "receiving_method_changes",
    eventTypes: [
      "donation.bank_details.created",
      "donation.bank_details.updated",
      "donation.upi.created",
      "donation.upi.updated",
      "donation.qr.uploaded",
      "donation.qr.replaced",
      "donation.receiving.change_executed",
    ],
    windowMinutes: 30,
    threshold: 4,
    severity: "high",
    groupBy: "church",
    description: "Unusual receiving-method or QR changes",
  },
  {
    id: "financial_change_burst",
    eventTypes: [
      "donation.bank_details.updated",
      "donation.upi.updated",
      "donation.qr.replaced",
      "donation.payment_method.enabled",
      "donation.payment_method.disabled",
      "donation.receiving.change_executed",
    ],
    windowMinutes: 30,
    threshold: 3,
    severity: "high",
    groupBy: "church",
    description: "Multiple sensitive financial changes in a short period",
  },
  {
    id: "razorpay_verification_failures",
    eventTypes: [
      "subscription.payment.verification_failed",
      "subscription.verification.signature_failed",
    ],
    windowMinutes: 15,
    threshold: 5,
    severity: "high",
    groupBy: "organization",
    description: "Repeated failed Razorpay verification attempts",
  },
  {
    id: "webhook_signature_failures",
    eventTypes: ["subscription.webhook.signature_failed"],
    windowMinutes: 15,
    threshold: 5,
    severity: "critical",
    groupBy: "global",
    description: "Unusual webhook signature failures",
  },
  {
    id: "notification_delivery_failures",
    eventTypes: ["audit.notification.dead_letter"],
    windowMinutes: 60,
    threshold: 5,
    severity: "high",
    groupBy: "global",
    description: "Sudden increase in failed notification delivery",
  },
  {
    id: "archive_failures",
    eventTypes: [
      "audit.archive.export_failed",
      "audit.archive.missing_batch",
      "audit.archive.integrity_failed",
    ],
    windowMinutes: 60,
    threshold: 3,
    severity: "critical",
    groupBy: "global",
    description: "Repeated archive export or verification failures",
  },
  {
    id: "reconciliation_mismatches",
    eventTypes: ["subscription.reconciliation.mismatch"],
    windowMinutes: 60,
    threshold: 3,
    severity: "critical",
    groupBy: "organization",
    description: "Repeated reconciliation mismatches",
  },
  {
    id: "privileged_financial_changes",
    eventTypes: [
      "donation.bank_details.updated",
      "donation.upi.updated",
      "donation.qr.replaced",
      "donation.receiving.change_executed",
    ],
    windowMinutes: 30,
    threshold: 3,
    severity: "high",
    groupBy: "actor",
    description: "Unexpected repeated financial changes by a privileged account",
  },
];

export function anomalyThresholdReached(count: number, threshold: number): boolean {
  return count >= threshold;
}

export function anomalyGroupKey(input: {
  ruleId: string;
  actorUserId?: string | null;
  churchId?: string | null;
  organizationId?: string | null;
}): string {
  return [
    input.ruleId,
    input.actorUserId ?? "-",
    input.churchId ?? "-",
    input.organizationId ?? "-",
  ].join(":");
}

export function readAnomalyRuleOverrides(
  env: Record<string, string | undefined> = process.env
): AnomalyRule[] {
  return ANOMALY_RULES.map((rule) => {
    const thresholdRaw = env[`ANOMALY_${rule.id.toUpperCase()}_THRESHOLD`];
    const windowRaw = env[`ANOMALY_${rule.id.toUpperCase()}_WINDOW_MINUTES`];
    const threshold = thresholdRaw ? Number(thresholdRaw) : rule.threshold;
    const windowMinutes = windowRaw ? Number(windowRaw) : rule.windowMinutes;
    return {
      ...rule,
      threshold:
        Number.isInteger(threshold) && threshold >= 2 ? threshold : rule.threshold,
      windowMinutes:
        Number.isInteger(windowMinutes) && windowMinutes >= 5
          ? windowMinutes
          : rule.windowMinutes,
    };
  });
}
