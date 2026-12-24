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

export function unusedCheckoutCancelDecision(input: {
  localSubscriptionId?: string | null;
  targetSubscriptionId: string;
  providerStatus?: string | null;
}): "skip_linked" | "skip_active" | "already_cancelled" | "cancel" {
  if (input.localSubscriptionId && input.localSubscriptionId === input.targetSubscriptionId) {
    return "skip_linked";
  }
  const status = input.providerStatus?.trim().toLowerCase() ?? "";
  if (status === "active") return "skip_active";
  if (ALREADY_CANCELLED_STATUSES.has(status)) return "already_cancelled";
  return "cancel";
}
