import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { billingReceipts, subscriptions } from "@/db/schema";
import {
  fetchRazorpayInvoice,
  fetchRazorpayInvoicesByPaymentId,
  fetchRazorpayPayment,
  fetchRazorpaySubscription,
  mapRazorpayPeriodDate,
  type RazorpayInvoiceResponse,
} from "@/lib/payments/razorpay-subscriptions";
import { receiptNumberForPayment } from "@/lib/subscription/billing-eligibility";
import {
  applyDisputeToReceiptState,
  applyRefundToReceiptState,
  associationMatchesOrganization,
  billingHoldSuspendsAccess,
  classifyDisputeEffect,
  classifyRefundEffect,
  entitlementChangeForPeriod,
  isRazorpayDisputeEvent,
  isRazorpayRefundEvent,
  parseReceiptFinancialState,
  refundHistoryFromPayment,
  resolvePaymentPeriodAssociation,
  serializeReceiptFinancialState,
  shouldIgnoreUnrelatedPayment,
  strongerRefundHistory,
  type PeriodAssociation,
  type RazorpayAdjustmentEvent,
  type ReceiptFinancialState,
} from "@/lib/subscription/razorpay-refund-policy";
import {
  disputeEventTypeFor,
  maskProviderIdentifier,
  recordSubscriptionSecurityEventBestEffort,
  refundEventTypeFor,
  SUBSCRIPTION_SECURITY_EVENTS,
} from "@/lib/security/subscription-events";

async function getOrganizationSubscription(organizationId: string) {
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.organizationId, organizationId))
    .limit(1);
  return row ?? null;
}

async function getSubscriptionForRazorpayId(subscriptionId: string) {
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.razorpaySubscriptionId, subscriptionId))
    .limit(1);
  return row ?? null;
}

async function receiptForPayment(paymentId: string) {
  const [row] = await db
    .select()
    .from(billingReceipts)
    .where(
      and(
        eq(billingReceipts.provider, "razorpay"),
        eq(billingReceipts.providerPaymentId, paymentId)
      )
    )
    .limit(1);
  return row ?? null;
}

async function resolveInvoice(input: {
  invoiceId?: string | null;
  paymentId: string;
}): Promise<RazorpayInvoiceResponse | null> {
  const invoiceId = input.invoiceId?.trim() || "";
  if (invoiceId) {
    return fetchRazorpayInvoice(invoiceId);
  }
  const invoices = await fetchRazorpayInvoicesByPaymentId(input.paymentId);
  return (
    invoices.find((invoice) => invoice.subscription_id?.trim()) ??
    invoices[0] ??
    null
  );
}

function receiptHasKnownCurrentPeriod(input: {
  periodEnd?: Date | null;
  now: number;
}): boolean {
  return Boolean(input.periodEnd && input.periodEnd.getTime() > input.now);
}

async function newerCurrentPeriodReceiptExists(input: {
  organizationId: string;
  subscriptionId: string;
  paymentId: string;
  now?: number;
}): Promise<boolean> {
  const rows = await db
    .select({
      providerPaymentId: billingReceipts.providerPaymentId,
      status: billingReceipts.status,
      periodEnd: billingReceipts.periodEnd,
    })
    .from(billingReceipts)
    .where(
      and(
        eq(billingReceipts.organizationId, input.organizationId),
        eq(billingReceipts.providerSubscriptionId, input.subscriptionId)
      )
    )
    .orderBy(desc(billingReceipts.paidAt));
  const now = input.now ?? Date.now();
  return rows.some((row) => {
    if (row.providerPaymentId === input.paymentId) return false;
    if (billingHoldSuspendsAccess(row.status)) return false;
    const state = parseReceiptFinancialState(row.status);
    if (state.unresolved) return false;
    if (state.refund === "full") return false;
    return receiptHasKnownCurrentPeriod({ periodEnd: row.periodEnd, now });
  });
}

async function resolveSubscriptionPeriod(input: {
  razorpaySubscriptionId: string;
  localStart?: Date | null;
  localEnd?: Date | null;
}): Promise<{ start: Date | null; end: Date | null }> {
  try {
    const live = await fetchRazorpaySubscription(input.razorpaySubscriptionId);
    return {
      start: mapRazorpayPeriodDate(live.current_start) ?? input.localStart ?? null,
      end: mapRazorpayPeriodDate(live.current_end) ?? input.localEnd ?? null,
    };
  } catch {
    return {
      start: input.localStart ?? null,
      end: input.localEnd ?? null,
    };
  }
}

export async function organizationSubscriptionHasBillingHold(input: {
  organizationId: string;
  razorpaySubscriptionId: string;
  currentPeriodEnd?: Date | null;
}): Promise<boolean> {
  const rows = await db
    .select({
      status: billingReceipts.status,
      periodStart: billingReceipts.periodStart,
      periodEnd: billingReceipts.periodEnd,
      paidAt: billingReceipts.paidAt,
      providerPaymentId: billingReceipts.providerPaymentId,
    })
    .from(billingReceipts)
    .where(
      and(
        eq(billingReceipts.organizationId, input.organizationId),
        eq(billingReceipts.providerSubscriptionId, input.razorpaySubscriptionId)
      )
    );
  const now = Date.now();
  const row = await getOrganizationSubscription(input.organizationId);
  return rows.some((receipt) => {
    const period = resolvePaymentPeriodAssociation({
      receiptPeriodStart: receipt.periodStart,
      receiptPeriodEnd: receipt.periodEnd,
      invoicePaidAt: receipt.paidAt,
      subscriptionPeriodStart: row?.currentPeriodStart ?? null,
      subscriptionPeriodEnd:
        input.currentPeriodEnd ?? row?.currentPeriodEnd ?? null,
      newerCurrentPeriodPaidReceiptExists: rows.some((other) => {
        if (other.providerPaymentId === receipt.providerPaymentId) return false;
        if (billingHoldSuspendsAccess(other.status)) return false;
        const state = parseReceiptFinancialState(other.status);
        if (state.unresolved || state.refund === "full") return false;
        return receiptHasKnownCurrentPeriod({ periodEnd: other.periodEnd, now });
      }),
      now,
    });
    if (period !== "current") return false;
    return billingHoldSuspendsAccess(
      serializeReceiptFinancialState({
        ...parseReceiptFinancialState(receipt.status),
        unresolved: false,
      })
    );
  });
}

async function persistReceiptState(input: {
  organizationId: string;
  paymentId: string;
  invoiceId?: string | null;
  subscriptionId: string;
  amountMinor: number;
  currency: string;
  state: ReceiptFinancialState;
  periodStart?: Date | null;
  periodEnd?: Date | null;
  paidAt?: Date | null;
}) {
  const status = serializeReceiptFinancialState(input.state);
  const existing = await receiptForPayment(input.paymentId);
  if (existing) {
    if (existing.organizationId !== input.organizationId) {
      throw new Error("Refund payment is bound to a different organization.");
    }
    await db
      .update(billingReceipts)
      .set({
        status,
        periodStart: existing.periodStart ?? input.periodStart ?? null,
        periodEnd: existing.periodEnd ?? input.periodEnd ?? null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(billingReceipts.id, existing.id),
          eq(billingReceipts.organizationId, input.organizationId),
          eq(billingReceipts.providerPaymentId, input.paymentId)
        )
      );
    return;
  }

  const paidAt = input.paidAt ?? new Date();
  await db
    .insert(billingReceipts)
    .values({
      organizationId: input.organizationId,
      provider: "razorpay",
      providerPaymentId: input.paymentId,
      providerInvoiceId: input.invoiceId ?? null,
      providerSubscriptionId: input.subscriptionId,
      receiptNumber: receiptNumberForPayment(input.paymentId, paidAt),
      description: "FaithSouls subscription payment",
      amountMinor: input.amountMinor,
      currency: input.currency.toUpperCase(),
      status,
      paidAt,
      periodStart: input.periodStart ?? null,
      periodEnd: input.periodEnd ?? null,
    })
    .onConflictDoNothing({
      target: [billingReceipts.provider, billingReceipts.providerPaymentId],
    });
}

async function suspendOrganizationPaidAccess(input: {
  organizationId: string;
  razorpaySubscriptionId: string;
}) {
  await db
    .update(subscriptions)
    .set({
      status: "incomplete",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(subscriptions.organizationId, input.organizationId),
        eq(subscriptions.razorpaySubscriptionId, input.razorpaySubscriptionId)
      )
    );
}

async function restoreOrganizationPaidAccessIfClear(input: {
  organizationId: string;
  razorpaySubscriptionId: string;
}) {
  const row = await getOrganizationSubscription(input.organizationId);
  if (!row || row.razorpaySubscriptionId !== input.razorpaySubscriptionId) return;
  const held = await organizationSubscriptionHasBillingHold({
    organizationId: input.organizationId,
    razorpaySubscriptionId: input.razorpaySubscriptionId,
    currentPeriodEnd: row.currentPeriodEnd,
  });
  if (held) return;
  if (!row.currentPeriodEnd || row.currentPeriodEnd.getTime() <= Date.now()) return;
  if (row.planId === "free") return;
  await db
    .update(subscriptions)
    .set({
      status: "active",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(subscriptions.organizationId, input.organizationId),
        eq(subscriptions.razorpaySubscriptionId, input.razorpaySubscriptionId)
      )
    );
}

async function applyEntitlementForPeriod(input: {
  period: PeriodAssociation;
  shouldSuspend: boolean;
  shouldRestore: boolean;
  organizationId: string;
  razorpaySubscriptionId: string;
}) {
  if (entitlementChangeForPeriod(input.period) !== "apply") return;
  if (input.shouldSuspend) {
    await suspendOrganizationPaidAccess({
      organizationId: input.organizationId,
      razorpaySubscriptionId: input.razorpaySubscriptionId,
    });
    return;
  }
  if (input.shouldRestore) {
    await restoreOrganizationPaidAccessIfClear({
      organizationId: input.organizationId,
      razorpaySubscriptionId: input.razorpaySubscriptionId,
    });
  }
}

export async function applyRazorpayRefundOrDisputeEvent(
  event: RazorpayAdjustmentEvent
): Promise<"ignored" | "applied"> {
  const payment = event.payload?.payment?.entity;
  const paymentId =
    payment?.id?.trim() ||
    event.payload?.refund?.entity?.payment_id?.trim() ||
    event.payload?.dispute?.entity?.payment_id?.trim() ||
    "";
  if (!paymentId) return "ignored";

  const receipt = await receiptForPayment(paymentId);
  let invoiceId = payment?.invoice_id ?? receipt?.providerInvoiceId ?? null;
  let invoice: RazorpayInvoiceResponse | null = null;
  try {
    invoice = await resolveInvoice({ invoiceId, paymentId });
  } catch (error) {
    if (!receipt) throw error;
  }
  const invoiceSubscriptionId =
    invoice?.subscription_id?.trim() || receipt?.providerSubscriptionId || null;
  if (
    shouldIgnoreUnrelatedPayment({
      receiptFound: Boolean(receipt),
      invoiceSubscriptionId,
    })
  ) {
    return "ignored";
  }

  const subscriptionRow = invoiceSubscriptionId
    ? await getSubscriptionForRazorpayId(invoiceSubscriptionId)
    : receipt
      ? await getOrganizationSubscription(receipt.organizationId)
      : null;
  if (
    !associationMatchesOrganization({
      receiptOrganizationId: receipt?.organizationId,
      subscriptionOrganizationId: subscriptionRow?.organizationId,
      receiptSubscriptionId: receipt?.providerSubscriptionId,
      invoiceSubscriptionId,
      organizationRazorpaySubscriptionId: subscriptionRow?.razorpaySubscriptionId,
    })
  ) {
    return "ignored";
  }
  if (!subscriptionRow?.razorpaySubscriptionId) return "ignored";

  const observedRefund = refundEventTypeFor(event.event);
  const observedDispute = disputeEventTypeFor(event.event);
  if (observedRefund || observedDispute) {
    await recordSubscriptionSecurityEventBestEffort({
      eventType: observedRefund ?? observedDispute!,
      category: observedRefund ? "refund" : "dispute",
      severity:
        event.event === "payment.dispute.created" ||
        event.event === "payment.dispute.lost"
          ? "critical"
          : "high",
      outcome: event.event === "refund.failed" ? "failed" : "detected",
      actor: { kind: "system", systemActor: "webhook.razorpay" },
      organizationId: subscriptionRow.organizationId,
      entityType: "billing_receipt",
      entityId: paymentId,
      metadata: {
        razorpayPaymentId: maskProviderIdentifier(paymentId),
        razorpaySubscriptionId: maskProviderIdentifier(
          subscriptionRow.razorpaySubscriptionId
        ),
        providerEventType: event.event,
      },
    });
  }

  let paymentAmount = payment?.amount ?? receipt?.amountMinor ?? 0;
  let amountRefunded = payment?.amount_refunded ?? 0;
  let paymentRefundStatus = payment?.refund_status ?? null;
  let currency = payment?.currency ?? receipt?.currency ?? "INR";
  if (!payment?.amount || payment.invoice_id == null) {
    try {
      const live = await fetchRazorpayPayment(paymentId);
      paymentAmount = live.amount;
      amountRefunded = live.amount_refunded;
      paymentRefundStatus = live.refund_status;
      currency = live.currency;
      invoiceId = live.invoice_id ?? invoiceId;
    } catch {
      if (!receipt) {
        throw new Error("Unable to confirm the subscription payment with Razorpay.");
      }
    }
  }

  const subscriptionPeriod = await resolveSubscriptionPeriod({
    razorpaySubscriptionId: subscriptionRow.razorpaySubscriptionId,
    localStart: subscriptionRow.currentPeriodStart,
    localEnd: subscriptionRow.currentPeriodEnd,
  });
  const period = resolvePaymentPeriodAssociation({
    receiptPeriodStart: receipt?.periodStart,
    receiptPeriodEnd: receipt?.periodEnd,
    invoiceBillingStart: mapRazorpayPeriodDate(invoice?.billing_start),
    invoiceBillingEnd: mapRazorpayPeriodDate(invoice?.billing_end),
    invoicePaidAt:
      mapRazorpayPeriodDate(invoice?.paid_at) ?? receipt?.paidAt ?? null,
    subscriptionPeriodStart: subscriptionPeriod.start,
    subscriptionPeriodEnd: subscriptionPeriod.end,
    newerCurrentPeriodPaidReceiptExists: await newerCurrentPeriodReceiptExists({
      organizationId: subscriptionRow.organizationId,
      subscriptionId: subscriptionRow.razorpaySubscriptionId,
      paymentId,
    }),
  });

  const currentState = parseReceiptFinancialState(receipt?.status);
  const liveRefund = refundHistoryFromPayment({
    paymentAmount,
    amountRefunded,
    paymentRefundStatus,
  });
  let nextState: ReceiptFinancialState = {
    ...currentState,
    refund: strongerRefundHistory(currentState.refund, liveRefund),
    unresolved: period === "unresolved",
  };

  const resolvedPeriodStart =
    receipt?.periodStart ??
    mapRazorpayPeriodDate(invoice?.billing_start) ??
    null;
  const resolvedPeriodEnd =
    receipt?.periodEnd ?? mapRazorpayPeriodDate(invoice?.billing_end) ?? null;

  if (isRazorpayRefundEvent(event.event)) {
    const refund = event.payload?.refund?.entity;
    if (event.event === "refund.failed") {
      nextState = {
        ...nextState,
        refund: liveRefund,
      };
    } else {
      const effect = classifyRefundEffect({
        event: event.event,
        refundStatus: refund?.status,
        paymentAmount,
        amountRefunded,
        refundAmount: refund?.amount,
        paymentRefundStatus,
      });
      if (effect === "none" && event.event !== "refund.speed_changed") {
        return "ignored";
      }
      nextState = applyRefundToReceiptState(nextState, effect);
    }
    await persistReceiptState({
      organizationId: subscriptionRow.organizationId,
      paymentId,
      invoiceId,
      subscriptionId: subscriptionRow.razorpaySubscriptionId,
      amountMinor: paymentAmount,
      currency,
      state: nextState,
      periodStart: resolvedPeriodStart,
      periodEnd: resolvedPeriodEnd,
      paidAt: mapRazorpayPeriodDate(invoice?.paid_at) ?? receipt?.paidAt ?? null,
    });
    const holds = billingHoldSuspendsAccess(
      serializeReceiptFinancialState({ ...nextState, unresolved: false })
    );
    const previousStatus = subscriptionRow.status;
    await applyEntitlementForPeriod({
      period,
      shouldSuspend: holds,
      shouldRestore: event.event === "refund.failed" && !holds,
      organizationId: subscriptionRow.organizationId,
      razorpaySubscriptionId: subscriptionRow.razorpaySubscriptionId,
    });
    const after = await getOrganizationSubscription(subscriptionRow.organizationId);
    if (holds && previousStatus === "active" && after?.status === "incomplete") {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.entitlementSuspended,
        category: "subscription",
        severity: "critical",
        outcome: "success",
        actor: { kind: "system", systemActor: "webhook.razorpay" },
        organizationId: subscriptionRow.organizationId,
        metadata: {
          razorpaySubscriptionId: maskProviderIdentifier(
            subscriptionRow.razorpaySubscriptionId
          ),
          entitlementResult: "suspended",
        },
      });
    }
    if (
      event.event === "refund.failed" &&
      !holds &&
      previousStatus !== "active" &&
      after?.status === "active"
    ) {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.entitlementRestored,
        category: "subscription",
        severity: "important",
        outcome: "success",
        actor: { kind: "system", systemActor: "webhook.razorpay" },
        organizationId: subscriptionRow.organizationId,
        metadata: {
          razorpaySubscriptionId: maskProviderIdentifier(
            subscriptionRow.razorpaySubscriptionId
          ),
          entitlementResult: "restored",
        },
      });
    }
    return "applied";
  }

  if (isRazorpayDisputeEvent(event.event)) {
    const dispute = event.payload?.dispute?.entity;
    const effect = classifyDisputeEffect({
      event: event.event,
      disputeStatus: dispute?.status,
      amountDeducted: dispute?.amount_deducted,
      disputeAmount: dispute?.amount,
      paymentAmount,
    });
    if (effect === "none") return "ignored";
    nextState = applyDisputeToReceiptState(nextState, effect);
    await persistReceiptState({
      organizationId: subscriptionRow.organizationId,
      paymentId,
      invoiceId,
      subscriptionId: subscriptionRow.razorpaySubscriptionId,
      amountMinor: paymentAmount,
      currency,
      state: nextState,
      periodStart: resolvedPeriodStart,
      periodEnd: resolvedPeriodEnd,
      paidAt: mapRazorpayPeriodDate(invoice?.paid_at) ?? receipt?.paidAt ?? null,
    });
    const holds = billingHoldSuspendsAccess(
      serializeReceiptFinancialState({ ...nextState, unresolved: false })
    );
    const previousStatus = subscriptionRow.status;
    await applyEntitlementForPeriod({
      period,
      shouldSuspend: holds,
      shouldRestore: effect === "restore" && !holds,
      organizationId: subscriptionRow.organizationId,
      razorpaySubscriptionId: subscriptionRow.razorpaySubscriptionId,
    });
    if (event.event === "payment.dispute.lost") {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.chargebackDetected,
        category: "dispute",
        severity: "critical",
        outcome: "detected",
        actor: { kind: "system", systemActor: "webhook.razorpay" },
        organizationId: subscriptionRow.organizationId,
        metadata: {
          razorpayPaymentId: maskProviderIdentifier(paymentId),
          razorpaySubscriptionId: maskProviderIdentifier(
            subscriptionRow.razorpaySubscriptionId
          ),
        },
      });
    }
    const after = await getOrganizationSubscription(subscriptionRow.organizationId);
    if (holds && previousStatus === "active" && after?.status === "incomplete") {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.entitlementSuspended,
        category: "subscription",
        severity: "critical",
        outcome: "success",
        actor: { kind: "system", systemActor: "webhook.razorpay" },
        organizationId: subscriptionRow.organizationId,
        metadata: {
          razorpaySubscriptionId: maskProviderIdentifier(
            subscriptionRow.razorpaySubscriptionId
          ),
          entitlementResult: "suspended",
        },
      });
    }
    if (
      effect === "restore" &&
      !holds &&
      previousStatus !== "active" &&
      after?.status === "active"
    ) {
      await recordSubscriptionSecurityEventBestEffort({
        eventType: SUBSCRIPTION_SECURITY_EVENTS.entitlementRestored,
        category: "subscription",
        severity: "important",
        outcome: "success",
        actor: { kind: "system", systemActor: "webhook.razorpay" },
        organizationId: subscriptionRow.organizationId,
        metadata: {
          razorpaySubscriptionId: maskProviderIdentifier(
            subscriptionRow.razorpaySubscriptionId
          ),
          entitlementResult: "restored",
        },
      });
    }
    return "applied";
  }

  return "ignored";
}
