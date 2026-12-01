import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/db";
import {
  billingReceipts,
  notifications,
  organizations,
  subscriptionCheckoutAttempts,
  subscriptions,
  users,
} from "@/db/schema";
import { EmailService } from "@/lib/email";
import { createUserNotifications } from "@/lib/postgres/features";
import type { RazorpayInvoiceResponse } from "@/lib/payments/razorpay-subscriptions";
import { formatReceiptAmount } from "@/lib/subscription/receipt-pdf";
import { getPlan } from "@/lib/subscription/plans";
import type { PlanId } from "@/types/subscription";

function paymentIdsFromInvoices(invoices: RazorpayInvoiceResponse[]): string[] {
  return [
    ...new Set(
      invoices
        .filter((invoice) => invoice.status?.toLowerCase() === "paid")
        .map((invoice) => invoice.payment_id?.trim() || "")
        .filter(Boolean)
    ),
  ];
}

function invoiceUrlFor(
  invoices: RazorpayInvoiceResponse[],
  paymentId: string
): string | null {
  const match = invoices.find((invoice) => invoice.payment_id?.trim() === paymentId);
  const url = match?.short_url?.trim();
  return url && /^https:\/\//i.test(url) ? url : null;
}

function formatWhen(value: Date | null | undefined): string | null {
  if (!value) return null;
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(value);
}

export async function notifySubscriptionPayments({
  organizationId,
  invoices,
  planId,
  billingInterval,
  subscriptionId,
  status,
  nextBillingDate,
  initialActivation,
}: {
  organizationId: string;
  invoices: RazorpayInvoiceResponse[];
  planId: PlanId;
  billingInterval: "monthly" | "yearly" | null;
  subscriptionId: string;
  status: string;
  nextBillingDate?: Date | null;
  initialActivation: boolean;
}): Promise<void> {
  const paymentIds = paymentIdsFromInvoices(invoices);
  if (paymentIds.length === 0 || !isPaidPlanId(planId)) return;

  const pending = await db
    .select()
    .from(billingReceipts)
    .where(
      and(
        eq(billingReceipts.organizationId, organizationId),
        inArray(billingReceipts.providerPaymentId, paymentIds),
        isNull(billingReceipts.confirmationSentAt)
      )
    );

  if (pending.length === 0) return;

  const [owner] = await db
    .select({
      userId: users.id,
      email: users.email,
      organizationName: organizations.name,
    })
    .from(organizations)
    .innerJoin(users, eq(users.id, organizations.ownerId))
    .where(eq(organizations.id, organizationId))
    .limit(1);

  if (!owner?.email?.trim()) {
    console.error("[subscription notice] organization owner email missing", {
      organizationId,
    });
    return;
  }

  const planName = getPlan(planId).name;
  const intervalLabel =
    billingInterval === "yearly" ? "Annual" : billingInterval === "monthly" ? "Monthly" : "—";
  const nextLabel =
    nextBillingDate && nextBillingDate.getTime() > Date.now()
      ? formatWhen(nextBillingDate)
      : null;

  for (const receipt of pending) {
    const recurring = !initialActivation;
    const paymentDate = formatWhen(receipt.paidAt) ?? formatWhen(new Date()) ?? "";
    const title = recurring ? "Payment received" : "Subscription Activated";
    const message = recurring
      ? `Your ${planName} subscription payment on ${paymentDate} was received.`
      : `Your ${planName} subscription is now active. Your church workspace has been upgraded successfully.`;

    const [already] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, owner.userId),
          eq(notifications.type, "subscription"),
          eq(notifications.contentTitle, receipt.providerPaymentId)
        )
      )
      .limit(1);

    if (!already) {
      await createUserNotifications({
        userIds: [owner.userId],
        type: "subscription",
        organizationId,
        title,
        message,
        contentTitle: receipt.providerPaymentId,
      });
    }

    const result = await EmailService.sendSubscriptionPaymentNotice({
      to: owner.email,
      organizationName: owner.organizationName,
      planName,
      amount: formatReceiptAmount(receipt.amountMinor, receipt.currency),
      currency: receipt.currency,
      billingInterval: intervalLabel,
      paymentDate,
      paymentId: receipt.providerPaymentId,
      subscriptionId,
      status: status === "active" ? "Active" : status,
      nextBillingDate: nextLabel,
      invoiceUrl: invoiceUrlFor(invoices, receipt.providerPaymentId),
      recurring,
      organizationId,
    });

    if (!result.success) {
      console.error("[subscription notice] email failed", {
        organizationId,
        paymentId: receipt.providerPaymentId,
        error: result.error,
      });
      throw new Error(result.error || "Subscription confirmation email failed.");
    }

    await db
      .update(billingReceipts)
      .set({ confirmationSentAt: new Date() })
      .where(eq(billingReceipts.id, receipt.id));
  }
}

function isPaidPlanId(planId: string): planId is "starter" | "professional" {
  return planId === "starter" || planId === "professional";
}

async function billingOwner(organizationId: string) {
  const [owner] = await db
    .select({
      userId: users.id,
      email: users.email,
      organizationName: organizations.name,
    })
    .from(organizations)
    .innerJoin(users, eq(users.id, organizations.ownerId))
    .where(eq(organizations.id, organizationId))
    .limit(1);
  return owner ?? null;
}

export async function notifySubscriptionPaymentFailed(input: {
  razorpaySubscriptionId: string;
  paymentId?: string;
}): Promise<void> {
  const paymentId = input.paymentId?.trim();
  if (!paymentId) return;

  const [row] = await db
    .select({
      organizationId: subscriptions.organizationId,
      planId: subscriptions.planId,
    })
    .from(subscriptions)
    .where(eq(subscriptions.razorpaySubscriptionId, input.razorpaySubscriptionId))
    .limit(1);

  let organizationId = row?.organizationId;
  let planId = row?.planId;

  if (!organizationId || !planId) {
    const [attempt] = await db
      .select({
        organizationId: subscriptionCheckoutAttempts.organizationId,
        planId: subscriptionCheckoutAttempts.planId,
      })
      .from(subscriptionCheckoutAttempts)
      .where(
        eq(
          subscriptionCheckoutAttempts.providerSubscriptionId,
          input.razorpaySubscriptionId
        )
      )
      .limit(1);
    organizationId = attempt?.organizationId;
    planId = attempt?.planId;
  }

  if (!organizationId || !planId || !isPaidPlanId(planId)) return;

  const owner = await billingOwner(organizationId);
  if (!owner?.email?.trim()) return;

  const result = await EmailService.sendPaymentFailed({
    to: owner.email,
    organizationName: owner.organizationName,
    planName: getPlan(planId).name,
    organizationId,
    idempotencyKey: `billing-failed:${paymentId}`,
  });
  if (!result.success) {
    console.error("[subscription notice] payment failed email skipped", {
      organizationId,
    });
  }
}

export async function notifySubscriptionCancelled(input: {
  organizationId: string;
  planId: string;
  razorpaySubscriptionId: string;
  accessEndsOn?: Date | null;
  eventKey: string;
}): Promise<void> {
  if (!isPaidPlanId(input.planId)) return;
  const owner = await billingOwner(input.organizationId);
  if (!owner?.email?.trim()) return;

  const result = await EmailService.sendSubscriptionCancelled({
    to: owner.email,
    organizationName: owner.organizationName,
    planName: getPlan(input.planId).name,
    accessEndsOn: formatWhen(input.accessEndsOn),
    organizationId: input.organizationId,
    idempotencyKey: `billing-cancelled:${input.razorpaySubscriptionId}:${input.eventKey}`,
  });
  if (!result.success) {
    console.error("[subscription notice] cancellation email skipped", {
      organizationId: input.organizationId,
    });
  }
}
