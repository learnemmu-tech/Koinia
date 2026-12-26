export type CheckoutFailureDiagnostics = {
  code?: string;
  source?: string;
  step?: string;
  reason?: string;
  description?: string;
};

const ALREADY_CANCELLED_STATUSES = new Set(["cancelled", "canceled", "completed", "expired"]);

export function isBankDeclinedPayment(input: CheckoutFailureDiagnostics): boolean {
  const reason = input.reason?.trim().toLowerCase() ?? "";
  const source = input.source?.trim().toLowerCase() ?? "";
  const description = input.description?.trim().toLowerCase() ?? "";
  return (
    reason === "payment_declined" ||
    source === "remitter_bank" ||
    description.includes("bank declined")
  );
}

export function customerCheckoutFailureMessage(input: CheckoutFailureDiagnostics): string {
  if (isBankDeclinedPayment(input)) {
    return "Your bank declined this payment. Check with your bank or try another card.";
  }
  return "Payment could not be completed. You can try again with another payment method.";
}

export function isAlreadyCancelledRazorpayError(message: string): boolean {
  const text = message.toLowerCase();
  return (
    text.includes("not cancellable in cancelled status") ||
    text.includes("not cancellable in canceled status") ||
    text.includes("already cancelled") ||
    text.includes("already canceled")
  );
}

const IN_PROGRESS_CANCEL_SKIP = new Set([
  "active",
  "authenticated",
  "pending",
  "halted",
  "paused",
]);

export function unusedCheckoutCancelDecision(input: {
  localSubscriptionId?: string | null;
  targetSubscriptionId: string;
  providerStatus?: string | null;
}): "skip_linked" | "skip_active" | "skip_in_progress" | "skip_unverified" | "already_cancelled" | "cancel" {
  if (input.localSubscriptionId && input.localSubscriptionId === input.targetSubscriptionId) {
    return "skip_linked";
  }
  const status = input.providerStatus?.trim().toLowerCase() ?? "";
  if (!status) return "skip_unverified";
  if (status === "active") return "skip_active";
  if (IN_PROGRESS_CANCEL_SKIP.has(status)) return "skip_in_progress";
  if (ALREADY_CANCELLED_STATUSES.has(status)) return "already_cancelled";
  return "cancel";
}

function structuredProviderStatus(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" && Number.isInteger(status) ? status : null;
}

export function isUncertainProviderCreateFailure(error: unknown): boolean {
  const status = structuredProviderStatus(error);
  if (status != null) {
    if (status === 400 || status === 401 || status === 404) return false;
    return true;
  }
  if (error instanceof TypeError) return true;
  const raw = error instanceof Error ? error.message : "";
  const text = raw.toLowerCase();
  if (!text) return true;
  if (
    text.includes("unable to reach") ||
    text.includes("failed to fetch") ||
    text.includes("network") ||
    text.includes("timeout") ||
    text.includes("timed out") ||
    text.includes("rate limit")
  ) {
    return true;
  }
  if (
    text.includes("not configured") ||
    text.includes("authentication failed") ||
    text.includes("key id and key secret") ||
    text.includes("amount does not match") ||
    text.includes("was not found on this razorpay account") ||
    text.includes("is not a monthly") ||
    text.includes("is not a yearly")
  ) {
    return false;
  }
  return true;
}

export function customerSafeSubscriptionCreateError(error: unknown): {
  error: string;
  status: number;
  classification: string;
} {
  const raw = error instanceof Error ? error.message : "";
  const text = raw.toLowerCase();

  if (/domestic card/i.test(raw)) {
    return {
      error:
        "This card subscription cannot change plans in place. Choose the new plan again to schedule it for the end of the current period.",
      status: 409,
      classification: "plan_change_deferred",
    };
  }
  if (text.includes("too many subscription")) {
    return {
      error: "Too many subscription attempts. Please try again later.",
      status: 429,
      classification: "rate_limited",
    };
  }
  if (
    text.includes("not configured") ||
    text.includes("authentication failed") ||
    text.includes("key id and key secret")
  ) {
    return {
      error: "Subscriptions are temporarily unavailable. Please try again later.",
      status: 503,
      classification: "provider_auth_or_config",
    };
  }
  if (text.includes("rate limit")) {
    return {
      error: "Subscription checkout is busy. Wait a moment and try again.",
      status: 503,
      classification: "provider_rate_limit",
    };
  }
  if (
    text.includes("unable to reach razorpay") ||
    text.includes("failed to fetch") ||
    text.includes("network")
  ) {
    return {
      error: "Unable to reach the payment provider. Check your connection and try again.",
      status: 503,
      classification: "provider_unreachable",
    };
  }
  if (
    text.includes("amount does not match") ||
    text.includes("was not found on this razorpay account") ||
    text.includes("is not a monthly") ||
    text.includes("is not a yearly") ||
    text.includes("plan id")
  ) {
    return {
      error: "This plan is temporarily unavailable. Please try again later.",
      status: 503,
      classification: "plan_mismatch",
    };
  }
  if (text.includes("already exists") || text.includes("unique")) {
    return {
      error: "A subscription for this plan already exists.",
      status: 409,
      classification: "duplicate_subscription",
    };
  }
  return {
    error: "Unable to start subscription.",
    status: 503,
    classification: "create_failed",
  };
}
