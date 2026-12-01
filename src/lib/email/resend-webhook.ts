import "server-only";

import {
  applyProviderEmailStatus,
  claimEmailWebhookEvent,
  markEmailWebhookProcessed,
} from "./email-log";
import { mapResendEventToStatus } from "./email-status";
import {
  parseResendWebhookPayload,
  providerErrorForEmailStatus,
  resendWebhookDedupeId,
} from "./webhook-payload";
import { verifyResendWebhookSignature } from "./webhook-signature";

export function verifyResendWebhookRequest(
  payload: string,
  headers: Headers
): boolean {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim() ?? "";
  return verifyResendWebhookSignature({
    payload,
    svixId: headers.get("svix-id"),
    svixTimestamp: headers.get("svix-timestamp"),
    svixSignature: headers.get("svix-signature"),
    secret,
  });
}

export async function processResendWebhookPayload(
  payload: string,
  options?: { svixId?: string | null }
): Promise<{ ok: boolean; duplicate?: boolean; ignored?: boolean }> {
  const parsed = parseResendWebhookPayload(payload);
  if (!parsed) return { ok: false };

  const status = mapResendEventToStatus(parsed.eventType);
  if (!status) return { ok: true, ignored: true };

  const eventId = resendWebhookDedupeId({
    svixId: options?.svixId,
    eventType: parsed.eventType,
    providerMessageId: parsed.providerMessageId,
    createdAt: parsed.createdAt,
  });

  const claim = await claimEmailWebhookEvent({
    eventId,
    eventType: parsed.eventType,
    providerMessageId: parsed.providerMessageId,
  });
  if (claim === "duplicate") {
    return { ok: true, duplicate: true };
  }

  if (parsed.providerMessageId) {
    await applyProviderEmailStatus({
      providerMessageId: parsed.providerMessageId,
      status,
      error: providerErrorForEmailStatus(status),
    });
  }

  await markEmailWebhookProcessed(eventId);
  return { ok: true };
}
