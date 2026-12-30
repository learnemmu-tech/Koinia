export const SECURITY_DASHBOARD_PAGE_SIZE = 25;
export const SECURITY_DASHBOARD_MAX_PAGE = 200;
export const SECURITY_DASHBOARD_MAX_SEARCH = 128;

export const CHURCH_ADMIN_SECURITY_EVENT_TYPES = [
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
] as const;

export const CHURCH_ADMIN_SUBSCRIPTION_EVENT_TYPES = [
  "subscription.activated",
  "subscription.renewed",
  "subscription.payment.failed",
  "subscription.entitlement.changed",
  "subscription.entitlement.suspended",
  "subscription.entitlement.restored",
] as const;

export const BILLING_ADMIN_SECURITY_EVENT_TYPES = [
  "subscription.checkout.initiated",
  "subscription.checkout.created",
  "subscription.checkout.failed",
  "subscription.checkout.abandoned",
  "subscription.checkout.unknown_outcome",
  "subscription.payment.verified",
  "subscription.payment.verification_failed",
  "subscription.activated",
  "subscription.renewed",
  "subscription.activation.rejected",
  "subscription.payment.failed",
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
] as const;

export const CHURCH_ADMIN_SECURITY_EVENT_TYPE_SET = new Set<string>(
  CHURCH_ADMIN_SECURITY_EVENT_TYPES
);
export const CHURCH_ADMIN_SUBSCRIPTION_EVENT_TYPE_SET = new Set<string>(
  CHURCH_ADMIN_SUBSCRIPTION_EVENT_TYPES
);
export const BILLING_ADMIN_SECURITY_EVENT_TYPE_SET = new Set<string>(
  BILLING_ADMIN_SECURITY_EVENT_TYPES
);

export const BILLING_METADATA_KEYS = [
  "amount",
  "amountMinor",
  "amount_minor",
  "currency",
  "receipt",
  "receiptNumber",
  "receipt_number",
  "razorpayPaymentId",
  "razorpaySubscriptionId",
  "razorpayPlanId",
  "razorpayCustomerId",
  "providerPaymentId",
  "providerSubscriptionId",
  "providerInvoiceId",
  "paymentId",
  "invoiceId",
  "planId",
] as const;
