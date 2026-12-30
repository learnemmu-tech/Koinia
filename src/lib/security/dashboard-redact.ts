import { redactSecurityMetadata } from "./mask";
import { BILLING_METADATA_KEYS } from "./dashboard-scope";

const BILLING_KEY_SET = new Set(
  BILLING_METADATA_KEYS.map((key) => key.toLowerCase())
);

const DONOR_KEY_PATTERN =
  /(donor|payer|customer[_-]?name|customer[_-]?email|utr|reference[_-]?number)/i;

function stripKeys(
  metadata: Record<string, unknown>,
  shouldStrip: (key: string) => boolean
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (shouldStrip(key)) continue;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      output[key] = stripKeys(value as Record<string, unknown>, shouldStrip);
      continue;
    }
    output[key] = value;
  }
  return output;
}

export function redactDashboardMetadata(input: {
  metadata: unknown;
  audience: "super_admin" | "church_admin" | "billing_admin";
  eventType: string;
}): Record<string, unknown> {
  let redacted: Record<string, unknown> = {};
  try {
    redacted = redactSecurityMetadata(input.metadata ?? {});
  } catch {
    redacted = {};
  }

  if (input.audience === "church_admin") {
    redacted = stripKeys(redacted, (key) => DONOR_KEY_PATTERN.test(key));
    if (input.eventType.startsWith("subscription.")) {
      redacted = stripKeys(
        redacted,
        (key) =>
          BILLING_KEY_SET.has(key.toLowerCase()) ||
          /razorpay|receipt|amount|payment[_-]?id|invoice/i.test(key)
      );
    }
  }

  return redacted;
}
