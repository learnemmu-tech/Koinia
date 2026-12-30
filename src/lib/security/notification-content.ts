import type { SecurityNotificationAudience } from "./notification-policy";

export type SecurityNotificationContent = {
  title: string;
  message: string;
  actionPath: string;
  actionLabel: string;
  details: Record<string, string>;
};

const EVENT_TITLES: Record<string, string> = {
  "donation.submitted": "Donation submitted",
  "donation.verified": "Donation verified",
  "donation.rejected": "Donation rejected",
  "donation.amount_corrected": "Donation amount corrected",
  "donation.recorded_offline": "Offline donation recorded",
  "donation.bank_details.created": "Bank receiving details added",
  "donation.bank_details.updated": "Bank receiving details changed",
  "donation.bank_details.deleted": "Bank receiving details removed",
  "donation.upi.created": "UPI receiving method added",
  "donation.upi.updated": "UPI receiving method changed",
  "donation.upi.deleted": "UPI receiving method removed",
  "donation.qr.uploaded": "Donation QR uploaded",
  "donation.qr.replaced": "Donation QR replaced",
  "donation.qr.deleted": "Donation QR removed",
  "donation.receiving.authorization_granted": "Receiving authorization granted",
  "donation.receiving.authorization_revoked": "Receiving authorization revoked",
  "donation.payment_method.enabled": "Donation method enabled",
  "donation.payment_method.disabled": "Donation method disabled",
  "donation.receiving.change_requested": "Receiving change awaiting approval",
  "donation.receiving.change_approved": "Receiving change approved",
  "donation.receiving.change_rejected": "Receiving change rejected",
  "donation.receiving.change_executed": "Receiving change applied",
  "donation.receiving.single_admin_exception": "Receiving change applied by the only administrator",
  "authentication.signup": "Account created",
  "security.retention.connection_audit_overdue": "Connection audit retention overdue",
  "privilege.church_role.changed": "Church role changed",
  "security.anomaly.detected": "Security anomaly detected",
  "security.incident.opened": "Security incident opened",
  "subscription.checkout.created": "Subscription checkout created",
  "subscription.checkout.failed": "Subscription checkout failed",
  "subscription.checkout.unknown_outcome": "Subscription checkout needs review",
  "subscription.activated": "Subscription activated",
  "subscription.renewed": "Subscription renewed",
  "subscription.payment.failed": "Subscription payment failed",
  "subscription.entitlement.changed": "Subscription status changed",
  "subscription.entitlement.suspended": "Paid access suspended",
  "subscription.entitlement.restored": "Paid access restored",
  "subscription.refund.processed": "Subscription refund recorded",
  "subscription.dispute.created": "Payment dispute opened",
  "subscription.dispute.lost": "Payment dispute lost",
  "subscription.chargeback.detected": "Chargeback detected",
  "subscription.reconciliation.mismatch": "Billing reconciliation mismatch",
  "subscription.webhook.signature_failed": "Invalid payment webhook signature",
  "subscription.cross_tenant_access_denied": "Cross-tenant billing access denied",
};

function billingPath(audience: SecurityNotificationAudience): string {
  if (audience === "church_admin") return "/dashboard";
  if (audience === "super_admin") return "/dashboard";
  return "/dashboard/billing";
}

function donationPath(): string {
  return "/dashboard/content?tab=donations";
}

export function buildSecurityNotificationContent(input: {
  eventType: string;
  audience: SecurityNotificationAudience;
  organizationName?: string | null;
  churchName?: string | null;
  occurredAt: Date;
  severity: string;
}): SecurityNotificationContent {
  const title = EVENT_TITLES[input.eventType] ?? "Security notice";
  const occurred = input.occurredAt.toISOString();
  const churchScoped = input.eventType.startsWith("donation.");
  const tenantLabel = churchScoped
    ? input.churchName?.trim() || "your church"
    : input.organizationName?.trim() || "your organization";

  let message: string;
  if (input.audience === "church_admin" && !churchScoped) {
    message = `${title} for ${tenantLabel}. Open the dashboard to review the current church status.`;
  } else if (input.audience === "church_admin") {
    message = `${title} for ${tenantLabel}. Review the church donation records if you need to take action.`;
  } else if (input.audience === "billing_admin") {
    message = `${title} for ${tenantLabel}. Review billing if a payment or entitlement change needs attention.`;
  } else {
    message = `${title}. Severity ${input.severity}. Review the affected tenant if follow-up is required.`;
  }

  const details: Record<string, string> = {
    Event: title,
    When: occurred,
  };
  if (input.audience !== "church_admin" || churchScoped) {
    if (input.churchName?.trim()) details.Church = input.churchName.trim();
  }
  if (input.audience !== "church_admin" && input.organizationName?.trim()) {
    details.Organization = input.organizationName.trim();
  }
  if (input.audience === "church_admin" && !churchScoped) {
    details.Status = title;
  }

  return {
    title,
    message,
    actionPath: churchScoped ? donationPath() : billingPath(input.audience),
    actionLabel: "Open in FaithSouls",
    details,
  };
}

export function contentContainsSensitiveBillingDetail(
  content: SecurityNotificationContent
): boolean {
  const haystack = `${content.title} ${content.message} ${JSON.stringify(content.details)}`.toLowerCase();
  return (
    haystack.includes("razorpay") ||
    haystack.includes("receipt") ||
    haystack.includes("amount") ||
    /₹|inr|payment id|sub_/.test(haystack)
  );
}
