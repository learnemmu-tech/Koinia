/**
 * Razorpay refund and dispute webhook policy for FaithSouls subscriptions.
 * Field names come from Razorpay refund, dispute, payment, and invoice docs.
 * Refund and dispute payloads identify a payment. They do not include subscription_id.
 * FaithSouls records provider outcomes only and never issues refunds.
 */

export const RAZORPAY_REFUND_EVENTS = new Set([
  "refund.created",
  "refund.processed",
  "refund.failed",
  "refund.speed_changed",
]);

export const RAZORPAY_DISPUTE_EVENTS = new Set([
  "payment.dispute.created",
  "payment.dispute.won",
  "payment.dispute.lost",
  "payment.dispute.closed",
  "payment.dispute.under_review",
  "payment.dispute.action_required",
]);

export type RazorpayRefundEntity = {
  id?: string;
  amount?: number;
  currency?: string;
  payment_id?: string;
  status?: string;
};

export type RazorpayDisputeEntity = {
  id?: string;
  payment_id?: string;
  amount?: number;
  currency?: string;
  amount_deducted?: number;
  status?: string;
  phase?: string;
};

export type RazorpayAdjustmentPaymentEntity = {
  id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  order_id?: string | null;
  invoice_id?: string | null;
  amount_refunded?: number;
  refund_status?: string | null;
  captured?: boolean;
};

export type RazorpayAdjustmentEvent = {
  id?: string;
  event: string;
  payload?: {
    refund?: { entity?: RazorpayRefundEntity };
    payment?: { entity?: RazorpayAdjustmentPaymentEntity };
    dispute?: { entity?: RazorpayDisputeEntity };
  };
};

export type RefundEntitlementEffect = "none" | "partial" | "full";
export type DisputeEntitlementEffect = "none" | "suspend" | "restore" | "lost";
export type RefundHistory = "none" | "partial" | "full";
export type DisputeHold = "none" | "open" | "lost";
export type PeriodAssociation = "current" | "older" | "unresolved";

export type ReceiptFinancialState = {
  refund: RefundHistory;
  dispute: DisputeHold;
  unresolved: boolean;
};

export function isRazorpayRefundEvent(event: string): boolean {
  return RAZORPAY_REFUND_EVENTS.has(event);
}

export function isRazorpayDisputeEvent(event: string): boolean {
  return RAZORPAY_DISPUTE_EVENTS.has(event);
}

export function isRazorpayAdjustmentEvent(event: string): boolean {
  return isRazorpayRefundEvent(event) || isRazorpayDisputeEvent(event);
}

export function parseRazorpayAdjustmentEvent(
  payload: string
): RazorpayAdjustmentEvent {
  return JSON.parse(payload) as RazorpayAdjustmentEvent;
}

export function parseReceiptFinancialState(
  status: string | null | undefined
): ReceiptFinancialState {
  const parts = (status ?? "paid")
    .trim()
    .toLowerCase()
    .split(":")
    .filter(Boolean);
  const unresolved = parts.includes("unresolved");
  const dispute: DisputeHold = parts.includes("chargeback_lost")
    ? "lost"
    : parts.includes("disputed")
      ? "open"
      : "none";
  const refund: RefundHistory = parts.includes("refunded")
    ? "full"
    : parts.includes("partially_refunded")
      ? "partial"
      : "none";
  return { refund, dispute, unresolved };
}

export function serializeReceiptFinancialState(
  state: ReceiptFinancialState
): string {
  const parts: string[] = [];
  if (state.unresolved) parts.push("unresolved");
  if (state.dispute === "lost") parts.push("chargeback_lost");
  else if (state.dispute === "open") parts.push("disputed");
  if (state.refund === "full") parts.push("refunded");
  else if (state.refund === "partial") parts.push("partially_refunded");
  return parts.join(":") || "paid";
}

export function strongerRefundHistory(
  current: RefundHistory,
  incoming: RefundHistory
): RefundHistory {
  if (current === "full" || incoming === "full") return "full";
  if (current === "partial" || incoming === "partial") return "partial";
  return "none";
}

export function billingHoldSuspendsAccess(
  status: string | null | undefined
): boolean {
  const state = parseReceiptFinancialState(status);
  if (state.unresolved) return false;
  return state.refund === "full" || state.dispute !== "none";
}

export function classifyRefundEffect(input: {
  event: string;
  refundStatus?: string | null;
  paymentAmount?: number | null;
  amountRefunded?: number | null;
  refundAmount?: number | null;
  paymentRefundStatus?: string | null;
}): RefundEntitlementEffect {
  if (input.event === "refund.speed_changed") return "none";
  if (input.event === "refund.failed") return "none";
  const processed =
    input.event === "refund.processed" ||
    input.refundStatus?.trim().toLowerCase() === "processed";
  if (!processed) return "none";

  const paymentAmount = input.paymentAmount ?? 0;
  const amountRefunded = input.amountRefunded ?? input.refundAmount ?? 0;
  const refundStatus = input.paymentRefundStatus?.trim().toLowerCase() ?? "";
  if (refundStatus === "full") return "full";
  if (paymentAmount > 0 && amountRefunded >= paymentAmount) return "full";
  if (refundStatus === "partial" || amountRefunded > 0) return "partial";
  return "none";
}

export function classifyDisputeEffect(input: {
  event: string;
  disputeStatus?: string | null;
  amountDeducted?: number | null;
  disputeAmount?: number | null;
  paymentAmount?: number | null;
}): DisputeEntitlementEffect {
  const status = input.disputeStatus?.trim().toLowerCase() ?? "";
  if (
    input.event === "payment.dispute.won" ||
    input.event === "payment.dispute.lost" ||
    input.event === "payment.dispute.closed"
  ) {
    if (input.event === "payment.dispute.won" || status === "won") {
      return "restore";
    }
    if (input.event === "payment.dispute.lost" || status === "lost") {
      return "lost";
    }
    const deducted = input.amountDeducted ?? 0;
    return deducted > 0 ? "lost" : "restore";
  }
  if (
    input.event === "payment.dispute.created" ||
    input.event === "payment.dispute.under_review" ||
    input.event === "payment.dispute.action_required" ||
    status === "open" ||
    status === "under_review"
  ) {
    return "suspend";
  }
  return "none";
}

export function applyRefundToReceiptState(
  current: ReceiptFinancialState,
  effect: RefundEntitlementEffect
): ReceiptFinancialState {
  if (effect === "none") return current;
  return {
    ...current,
    refund: strongerRefundHistory(
      current.refund,
      effect === "full" ? "full" : "partial"
    ),
  };
}

export function applyDisputeToReceiptState(
  current: ReceiptFinancialState,
  effect: DisputeEntitlementEffect
): ReceiptFinancialState {
  if (effect === "suspend") return { ...current, dispute: "open" };
  if (effect === "lost") return { ...current, dispute: "lost" };
  if (effect === "restore") return { ...current, dispute: "none" };
  return current;
}

export function refundHistoryFromPayment(input: {
  paymentAmount?: number | null;
  amountRefunded?: number | null;
  paymentRefundStatus?: string | null;
}): RefundHistory {
  const paymentAmount = input.paymentAmount ?? 0;
  const amountRefunded = input.amountRefunded ?? 0;
  const refundStatus = input.paymentRefundStatus?.trim().toLowerCase() ?? "";
  if (refundStatus === "full") return "full";
  if (paymentAmount > 0 && amountRefunded >= paymentAmount) return "full";
  if (refundStatus === "partial" || amountRefunded > 0) return "partial";
  return "none";
}

function asTime(value?: Date | number | null): number | null {
  if (value == null) return null;
  const time = value instanceof Date ? value.getTime() : value;
  return Number.isFinite(time) ? time : null;
}

export function resolvePaymentPeriodAssociation(input: {
  receiptPeriodStart?: Date | number | null;
  receiptPeriodEnd?: Date | number | null;
  invoiceBillingStart?: Date | number | null;
  invoiceBillingEnd?: Date | number | null;
  invoicePaidAt?: Date | number | null;
  subscriptionPeriodStart?: Date | number | null;
  subscriptionPeriodEnd?: Date | number | null;
  newerCurrentPeriodPaidReceiptExists: boolean;
  now?: number;
}): PeriodAssociation {
  if (input.newerCurrentPeriodPaidReceiptExists) return "older";

  const now = input.now ?? Date.now();
  const receiptEnd = asTime(input.receiptPeriodEnd);
  const receiptStart = asTime(input.receiptPeriodStart);
  const invoiceEnd = asTime(input.invoiceBillingEnd);
  const invoiceStart = asTime(input.invoiceBillingStart);
  const paidAt = asTime(input.invoicePaidAt);
  const subStart = asTime(input.subscriptionPeriodStart);
  const subEnd = asTime(input.subscriptionPeriodEnd);

  const periodEnd = receiptEnd ?? invoiceEnd;
  const periodStart = receiptStart ?? invoiceStart;

  if (periodEnd != null) {
    if (periodEnd <= now) return "older";
    if (subStart != null && periodEnd <= subStart) return "older";
    if (subEnd != null && periodStart != null && periodStart >= subEnd) {
      return "older";
    }
    if (subStart != null && subEnd != null) {
      const overlaps =
        (periodStart == null || periodStart < subEnd) && periodEnd > subStart;
      return overlaps ? "current" : "older";
    }
    return "current";
  }

  if (paidAt != null && subStart != null && subEnd != null) {
    if (paidAt < subStart) return "older";
    if (paidAt >= subStart && paidAt <= subEnd && subEnd > now) return "current";
    if (subEnd <= now) return "older";
  }

  return "unresolved";
}

export function entitlementChangeForPeriod(
  period: PeriodAssociation
): "apply" | "record_only" {
  return period === "current" ? "apply" : "record_only";
}

export function associationMatchesOrganization(input: {
  receiptOrganizationId?: string | null;
  subscriptionOrganizationId?: string | null;
  receiptSubscriptionId?: string | null;
  invoiceSubscriptionId?: string | null;
  organizationRazorpaySubscriptionId?: string | null;
}): boolean {
  const receiptOrg = input.receiptOrganizationId?.trim() || "";
  const subscriptionOrg = input.subscriptionOrganizationId?.trim() || "";
  if (receiptOrg && subscriptionOrg && receiptOrg !== subscriptionOrg) {
    return false;
  }
  const receiptSub = input.receiptSubscriptionId?.trim() || "";
  const invoiceSub = input.invoiceSubscriptionId?.trim() || "";
  const orgSub = input.organizationRazorpaySubscriptionId?.trim() || "";
  if (receiptSub && invoiceSub && receiptSub !== invoiceSub) return false;
  if (orgSub && invoiceSub && orgSub !== invoiceSub) return false;
  if (orgSub && receiptSub && orgSub !== receiptSub) return false;
  return Boolean(receiptOrg || subscriptionOrg);
}

export function shouldIgnoreUnrelatedPayment(input: {
  receiptFound: boolean;
  invoiceSubscriptionId?: string | null;
}): boolean {
  if (input.receiptFound) return false;
  return !input.invoiceSubscriptionId?.trim();
}
