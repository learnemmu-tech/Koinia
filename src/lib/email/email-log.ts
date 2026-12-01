import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { emailMessages, emailWebhookEvents } from "@/db/schema";
import {
  canAdvanceEmailStatus,
  type EmailLogStatus,
} from "./email-status";

export async function findEmailByIdempotencyKey(idempotencyKey: string) {
  const [row] = await db
    .select()
    .from(emailMessages)
    .where(eq(emailMessages.idempotencyKey, idempotencyKey))
    .limit(1);
  return row ?? null;
}

export async function insertEmailLog(input: {
  recipient: string;
  sender: string;
  subject: string;
  templateId?: string;
  identityKey: string;
  userId?: string;
  organizationId?: string;
  churchId?: string;
  idempotencyKey?: string;
  status: EmailLogStatus;
}) {
  const [row] = await db
    .insert(emailMessages)
    .values({
      recipient: input.recipient,
      sender: input.sender,
      subject: input.subject,
      templateId: input.templateId,
      identityKey: input.identityKey,
      userId: input.userId,
      organizationId: input.organizationId,
      churchId: input.churchId,
      idempotencyKey: input.idempotencyKey,
      status: input.status,
    })
    .returning();
  return row;
}

export async function markEmailSubmitted(id: string, providerMessageId: string) {
  const [row] = await db
    .select()
    .from(emailMessages)
    .where(eq(emailMessages.id, id))
    .limit(1);
  if (!row) return;

  const status = canAdvanceEmailStatus(row.status, "submitted")
    ? "submitted"
    : row.status;

  await db
    .update(emailMessages)
    .set({
      status,
      providerMessageId,
      submittedAt: row.submittedAt ?? new Date(),
      error: status === "submitted" ? null : row.error,
    })
    .where(eq(emailMessages.id, id));
}

export async function markEmailFailed(id: string, error: string) {
  const [row] = await db
    .select()
    .from(emailMessages)
    .where(eq(emailMessages.id, id))
    .limit(1);
  if (!row) return;
  if (!canAdvanceEmailStatus(row.status, "failed")) return;

  await db
    .update(emailMessages)
    .set({
      status: "failed",
      error: error.slice(0, 500),
      failedAt: new Date(),
    })
    .where(eq(emailMessages.id, id));
}

export async function claimEmailWebhookEvent(input: {
  eventId: string;
  eventType: string;
  providerMessageId?: string;
}): Promise<"inserted" | "duplicate" | "retry"> {
  const inserted = await db
    .insert(emailWebhookEvents)
    .values({
      provider: "resend",
      eventId: input.eventId,
      eventType: input.eventType,
      providerMessageId: input.providerMessageId,
    })
    .onConflictDoNothing({
      target: [emailWebhookEvents.provider, emailWebhookEvents.eventId],
    })
    .returning({ id: emailWebhookEvents.id });
  if (inserted.length > 0) return "inserted";

  const [existing] = await db
    .select({ processedAt: emailWebhookEvents.processedAt })
    .from(emailWebhookEvents)
    .where(
      and(
        eq(emailWebhookEvents.provider, "resend"),
        eq(emailWebhookEvents.eventId, input.eventId)
      )
    )
    .limit(1);

  if (existing && !existing.processedAt) return "retry";
  return "duplicate";
}

export async function markEmailWebhookProcessed(eventId: string) {
  await db
    .update(emailWebhookEvents)
    .set({ processedAt: new Date() })
    .where(
      and(
        eq(emailWebhookEvents.provider, "resend"),
        eq(emailWebhookEvents.eventId, eventId),
        isNull(emailWebhookEvents.processedAt)
      )
    );
}

export async function applyProviderEmailStatus(input: {
  providerMessageId: string;
  status: EmailLogStatus;
  error?: string;
}) {
  const [row] = await db
    .select()
    .from(emailMessages)
    .where(eq(emailMessages.providerMessageId, input.providerMessageId))
    .limit(1);
  if (!row) return false;
  if (!canAdvanceEmailStatus(row.status, input.status)) return true;

  const now = new Date();
  await db
    .update(emailMessages)
    .set({
      status: input.status,
      error: input.error?.slice(0, 500) ?? row.error,
      deliveredAt: input.status === "delivered" ? now : row.deliveredAt,
      failedAt:
        input.status === "failed" ||
        input.status === "bounced" ||
        input.status === "complained"
          ? now
          : row.failedAt,
    })
    .where(eq(emailMessages.id, row.id));
  return true;
}
