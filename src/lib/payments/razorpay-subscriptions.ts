import "server-only";

import { createHmac, timingSafeEqual } from "crypto";

import { parseRazorpaySubscriptionTotalCount } from "@/lib/subscription/billing-eligibility";
import {
  expectedPlanAmountPaise,
  getPlanIdFromRazorpayPlanId,
  getRazorpayPlanId as resolveRazorpayPlanId,
  razorpayPeriodMatchesInterval,
} from "@/lib/subscription/razorpay-plan-ids";
import type { BillingInterval, PlanId } from "@/types/subscription";

export { getPlanIdFromRazorpayPlanId };

type RazorpaySubscriptionResponse = {
  id: string;
  plan_id: string;
  customer_id?: string | null;
  status: string;
  current_start?: number | string | null;
  current_end?: number | string | null;
  ended_at?: number | string | null;
  start_at?: number | string | null;
  end_at?: number | string | null;
  notes?: Record<string, string>;
  short_url?: string | null;
  change_scheduled_at?: number | null;
  created_at?: number | string | null;
};

type RazorpayCustomerResponse = {
  id: string;
  name?: string | null;
  email?: string | null;
  contact?: string | null;
};

type RazorpaySubscriptionEvent = {
  id?: string;
  event: string;
  payload?: {
    subscription?: { entity?: RazorpaySubscriptionResponse };
  };
};

function getKeyId(): string | null {
  return process.env.RAZORPAY_KEY?.trim() || process.env.RAZORPAY_KEY_ID?.trim() || null;
}

function getSecretKey(): string | null {
  return (
    process.env.RAZORPAY_SECRET_KEY?.trim() ||
    process.env.RAZORPAY_KEY_SECRET?.trim() ||
    null
  );
}

export function getRazorpayPublicKey(): string {
  const key = getKeyId();
  if (!key) throw new Error("Razorpay is not configured.");
  return key;
}

function getAuthHeader(): string {
  const key = getKeyId();
  const secret = getSecretKey();
  if (!key || !secret) {
    throw new Error("Razorpay subscription credentials are not configured.");
  }
  return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
}

export function getRazorpayPlanId(
  planId: Extract<PlanId, "starter" | "professional">,
  interval: BillingInterval = "monthly"
): string {
  return resolveRazorpayPlanId(planId, interval).razorpayPlanId;
}

function getTotalCount(): number {
  return parseRazorpaySubscriptionTotalCount(process.env.RAZORPAY_SUBSCRIPTION_TOTAL_COUNT);
}

export class RazorpayApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly reason?: string;
  readonly field?: string;
  readonly description?: string;

  constructor({
    status,
    code,
    reason,
    field,
    description,
  }: {
    status: number;
    code?: string;
    reason?: string;
    field?: string;
    description?: string;
  }) {
    const detail = [description, reason, code ? `(${code})` : null, `HTTP ${status}`]
      .filter(Boolean)
      .join(" ");
    super(detail || `Razorpay request failed (HTTP ${status})`);
    this.name = "RazorpayApiError";
    this.status = status;
    this.code = code;
    this.reason = reason;
    this.field = field;
    this.description = description;
  }
}

function razorpayErrorMessage(error: unknown, context: string): string {
  if (error instanceof TypeError) {
    return `Unable to reach Razorpay during ${context}. Check the network connection and try again.`;
  }
  if (!(error instanceof RazorpayApiError)) {
    return error instanceof Error && error.message
      ? error.message
      : `Razorpay ${context} failed.`;
  }
  if (
    error.status === 401 ||
    /authentication failed/i.test(`${error.description ?? ""} ${error.reason ?? ""}`)
  ) {
    return `Razorpay authentication failed during ${context}. Check that the Test or Live Key ID and Key Secret belong to the same account. ${error.message}`;
  }
  if (error.status === 429) {
    return `Razorpay rate limit reached during ${context}. Wait a moment and try again. ${error.message}`;
  }
  return `Razorpay ${context} failed. ${error.message}`;
}

function planLookupFailureMessage(
  envName: string,
  razorpayPlanId: string,
  error: unknown
): string {
  if (error instanceof RazorpayApiError) {
    const text = `${error.description ?? ""} ${error.reason ?? ""}`;
    const looksMissing =
      error.status === 404 ||
      (/could not be found|does not exist|invalid id|invalid or could not be found/i.test(
        text
      ) &&
        error.status !== 401 &&
        error.status !== 429);
    if (looksMissing) {
      return `${envName} (${razorpayPlanId}) was not found on this Razorpay account. ${error.message}`;
    }
  }
  return razorpayErrorMessage(error, "plan lookup");
}

async function razorpayRequest<T>(
  path: string,
  method: "GET" | "POST" | "PATCH",
  body?: Record<string, unknown>
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: {
        Authorization: getAuthHeader(),
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    throw error instanceof TypeError
      ? new TypeError("Failed to fetch Razorpay")
      : error;
  }

  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as
      | {
          error?: {
            code?: string;
            description?: string;
            field?: string;
            reason?: string;
          };
        }
      | null;
    throw new RazorpayApiError({
      status: response.status,
      code: error?.error?.code?.trim(),
      reason: error?.error?.reason?.trim(),
      field: error?.error?.field?.trim(),
      description: error?.error?.description?.trim(),
    });
  }

  return (await response.json()) as T;
}

export async function fetchRazorpaySubscription(
  subscriptionId: string
): Promise<RazorpaySubscriptionResponse> {
  return razorpayRequest<RazorpaySubscriptionResponse>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    "GET"
  );
}

export async function listRazorpaySubscriptions(input: {
  from: number;
  to: number;
  count?: number;
  skip?: number;
}): Promise<{ items: RazorpaySubscriptionResponse[]; complete: boolean }> {
  const count = Math.min(Math.max(input.count ?? 100, 1), 100);
  const skip = Math.max(input.skip ?? 0, 0);
  const params = new URLSearchParams({
    from: String(Math.floor(input.from)),
    to: String(Math.floor(input.to)),
    count: String(count),
    skip: String(skip),
  });
  const body = await razorpayRequest<{
    items?: RazorpaySubscriptionResponse[];
    count?: number;
  }>(`/subscriptions?${params.toString()}`, "GET");
  const items = Array.isArray(body.items) ? body.items : [];
  return { items, complete: items.length < count };
}

export async function ensureRazorpayCustomer({
  existingCustomerId,
  name,
  email,
  contact,
}: {
  existingCustomerId?: string | null;
  name?: string;
  email?: string;
  contact?: string;
}): Promise<string | null> {
  const customerId = existingCustomerId?.trim();
  if (customerId) {
    try {
      const existing = await razorpayRequest<RazorpayCustomerResponse>(
        `/customers/${encodeURIComponent(customerId)}`,
        "GET"
      );
      if (existing.id) return existing.id;
    } catch {
      // Recreate below if the stored id is no longer valid.
    }
  }

  if (!email && !contact) return null;

  const created = await razorpayRequest<RazorpayCustomerResponse>(
    "/customers",
    "POST",
    {
      ...(name ? { name } : {}),
      ...(email ? { email } : {}),
      ...(contact ? { contact } : {}),
      fail_existing: 0,
    }
  );
  return created.id ?? null;
}

export async function validateRazorpayCheckoutPlan({
  planId,
  billingInterval = "monthly",
}: {
  planId: Extract<PlanId, "starter" | "professional">;
  billingInterval?: BillingInterval;
}): Promise<{ razorpayPlanId: string }> {
  const resolved = resolveRazorpayPlanId(planId, billingInterval);
  const razorpayPlanId = resolved.razorpayPlanId;
  let plan: RazorpayPlanResponse;
  try {
    plan = await fetchRazorpayPlan(razorpayPlanId);
  } catch (error) {
    throw new Error(planLookupFailureMessage(resolved.envName, razorpayPlanId, error));
  }
  if (!razorpayPeriodMatchesInterval(plan.period, billingInterval)) {
    throw new Error(
      `${resolved.envName} is not a ${billingInterval} Razorpay plan.`
    );
  }
  const expectedAmount = expectedPlanAmountPaise(planId, billingInterval, resolved.campaign);
  const planAmount = plan.item?.amount;
  if (typeof planAmount !== "number" || planAmount !== expectedAmount) {
    throw new Error(
      `${resolved.envName} amount does not match the ${resolved.campaign} ${billingInterval} catalog price.`
    );
  }
  return { razorpayPlanId };
}

export async function createRazorpaySubscription({
  planId,
  organizationId,
  customerId,
  notifyEmail,
  notifyPhone,
  startAt,
  billingInterval = "monthly",
  checkoutAttemptId,
  requestId,
  planAlreadyValidated = false,
}: {
  planId: Extract<PlanId, "starter" | "professional">;
  organizationId: string;
  customerId?: string | null;
  notifyEmail?: string;
  notifyPhone?: string;
  startAt?: number;
  billingInterval?: BillingInterval;
  checkoutAttemptId?: string;
  requestId?: string;
  planAlreadyValidated?: boolean;
}): Promise<RazorpaySubscriptionResponse> {
  const linkedCustomerId = customerId?.trim() || undefined;
  const email = notifyEmail?.trim() || undefined;
  const phone = notifyPhone?.trim() || undefined;
  const canNotify = Boolean(linkedCustomerId || email || phone);
  const resolved = resolveRazorpayPlanId(planId, billingInterval);
  const razorpayPlanId = planAlreadyValidated
    ? resolved.razorpayPlanId
    : (await validateRazorpayCheckoutPlan({ planId, billingInterval })).razorpayPlanId;
  // POST /v1/subscriptions documents plan_id, total_count, quantity,
  // customer_notify, start_at, expire_by, addons, and notes only.
  // There is no Idempotency-Key or subscription-create idempotency header.
  return razorpayRequest<RazorpaySubscriptionResponse>("/subscriptions", "POST", {
    plan_id: razorpayPlanId,
    total_count: getTotalCount(),
    quantity: 1,
    customer_notify: canNotify ? 1 : 0,
    ...(linkedCustomerId ? { customer_id: linkedCustomerId } : {}),
    ...(!linkedCustomerId && (email || phone)
      ? {
          notify_info: {
            ...(email ? { notify_email: email } : {}),
            ...(phone ? { notify_phone: phone } : {}),
          },
        }
      : {}),
    ...(startAt ? { start_at: startAt } : {}),
    notes: {
      organizationId,
      planId,
      billingInterval,
      campaign: resolved.campaign,
      ...(checkoutAttemptId?.trim()
        ? { checkoutAttemptId: checkoutAttemptId.trim() }
        : {}),
      ...(requestId?.trim() ? { requestId: requestId.trim() } : {}),
      ...(startAt ? { replacesAtPeriodEnd: "true" } : {}),
    },
  });
}

export async function updateRazorpaySubscriptionPlan({
  subscriptionId,
  planId,
  billingInterval = "monthly",
}: {
  subscriptionId: string;
  planId: Extract<PlanId, "starter" | "professional">;
  billingInterval?: BillingInterval;
}): Promise<RazorpaySubscriptionResponse> {
  return razorpayRequest<RazorpaySubscriptionResponse>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    "PATCH",
    {
      plan_id: getRazorpayPlanId(planId, billingInterval),
      schedule_change_at: "cycle_end",
      customer_notify: 1,
    }
  );
}

export async function cancelRazorpaySubscription(
  subscriptionId: string,
  options?: { atCycleEnd?: boolean }
): Promise<RazorpaySubscriptionResponse> {
  const atCycleEnd = options?.atCycleEnd !== false;
  return razorpayRequest<RazorpaySubscriptionResponse>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
    "POST",
    { cancel_at_cycle_end: atCycleEnd ? 1 : 0 }
  );
}

export function verifyRazorpaySubscriptionSignature({
  paymentId,
  subscriptionId,
  signature,
}: {
  paymentId: string;
  subscriptionId: string;
  signature: string;
}): boolean {
  const secret = getSecretKey();
  if (!secret) return false;
  const expected = createHmac("sha256", secret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest("hex");
  return safeEqualHex(expected, signature);
}

export function verifyRazorpayWebhookSignature(
  payload: string,
  signature: string
): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret) return false;
  const expected = createHmac("sha256", secret).update(payload).digest("hex");
  return safeEqualHex(expected, signature);
}

function safeEqualHex(expected: string, signature: string): boolean {
  const expectedBuffer = Buffer.from(expected.toLowerCase(), "utf8");
  const signatureBuffer = Buffer.from(signature.trim().toLowerCase(), "utf8");
  return (
    expectedBuffer.length === signatureBuffer.length &&
    timingSafeEqual(expectedBuffer, signatureBuffer)
  );
}

export function parseRazorpaySubscriptionEvent(
  payload: string
): RazorpaySubscriptionEvent {
  return JSON.parse(payload) as RazorpaySubscriptionEvent;
}

export function mapRazorpayPeriodDate(
  value?: number | string | null
): Date | undefined {
  if (value == null || value === "") return undefined;
  const seconds = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return new Date(seconds * 1000);
}

export async function fetchRazorpayPayment(paymentId: string): Promise<{
  id: string;
  order_id: string | null;
  invoice_id: string | null;
  amount: number;
  amount_refunded: number;
  refund_status: string | null;
  currency: string;
  status: string;
  methodSummary: string | null;
}> {
  const response = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { Authorization: getAuthHeader() },
      cache: "no-store",
    }
  );
  if (!response.ok) {
    throw new Error("Unable to confirm the payment with Razorpay.");
  }
  const body = (await response.json()) as {
    id?: string;
    order_id?: string | null;
    invoice_id?: string | null;
    amount?: number;
    amount_refunded?: number;
    refund_status?: string | null;
    currency?: string;
    status?: string;
  };
  if (!body.id || typeof body.amount !== "number" || !body.currency || !body.status) {
    throw new Error("Unable to confirm the payment with Razorpay.");
  }
  const method = (body as { method?: string; card?: { last4?: string }; vpa?: string }).method;
  const card = (body as { card?: { last4?: string } }).card;
  const vpa = (body as { vpa?: string }).vpa;
  let methodSummary: string | null = null;
  const network = (body as { card?: { network?: string; last4?: string } }).card?.network;
  if (method === "card" && card?.last4) {
    methodSummary = `${network ? `${network} ` : ""}card ending ${card.last4}`;
  }
  else if (method === "upi" && vpa) methodSummary = `UPI ${vpa}`;
  else if (method) methodSummary = method.toUpperCase();
  return {
    id: body.id,
    order_id: body.order_id ?? null,
    invoice_id: body.invoice_id ?? null,
    amount: body.amount,
    amount_refunded:
      typeof body.amount_refunded === "number" ? body.amount_refunded : 0,
    refund_status: body.refund_status ?? null,
    currency: body.currency,
    status: body.status,
    methodSummary,
  };
}

export type RazorpayPlanResponse = {
  id: string;
  period: string;
  interval: number;
  item?: {
    amount?: number;
    currency?: string;
  };
};

export type RazorpayInvoiceResponse = {
  id: string;
  status: string;
  amount: number;
  amount_paid?: number;
  currency: string;
  payment_id?: string | null;
  subscription_id?: string | null;
  paid_at?: number | string | null;
  billing_start?: number | string | null;
  billing_end?: number | string | null;
  description?: string | null;
  customer_details?: { name?: string | null; email?: string | null };
  short_url?: string | null;
};

export async function fetchRazorpayPlan(planId: string): Promise<RazorpayPlanResponse> {
  return razorpayRequest<RazorpayPlanResponse>(
    `/plans/${encodeURIComponent(planId)}`,
    "GET"
  );
}

export async function fetchRazorpaySubscriptionInvoices(
  subscriptionId: string
): Promise<RazorpayInvoiceResponse[]> {
  const body = await razorpayRequest<{ items?: RazorpayInvoiceResponse[] }>(
    `/invoices?subscription_id=${encodeURIComponent(subscriptionId)}&count=100`,
    "GET"
  );
  return Array.isArray(body.items) ? body.items : [];
}

export async function fetchRazorpayInvoice(
  invoiceId: string
): Promise<RazorpayInvoiceResponse> {
  return razorpayRequest<RazorpayInvoiceResponse>(
    `/invoices/${encodeURIComponent(invoiceId)}`,
    "GET"
  );
}

export async function fetchRazorpayInvoicesByPaymentId(
  paymentId: string
): Promise<RazorpayInvoiceResponse[]> {
  const body = await razorpayRequest<{ items?: RazorpayInvoiceResponse[] }>(
    `/invoices?payment_id=${encodeURIComponent(paymentId)}&count=10`,
    "GET"
  );
  return Array.isArray(body.items) ? body.items : [];
}

export type { RazorpayCustomerResponse, RazorpaySubscriptionResponse };
