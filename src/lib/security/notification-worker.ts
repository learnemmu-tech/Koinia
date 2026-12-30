import "server-only";

import { and, eq } from "drizzle-orm";

import { db, getPool } from "@/db";
import {
  churches,
  notifications,
  organizations,
  securityEvents,
  securityNotificationOutbox,
  users,
} from "@/db/schema";
import { AdminNotificationEmail } from "@/emails/templates/admin-notification-email";
import { sendEmail } from "@/lib/email/send-email";

import { buildSecurityNotificationContent } from "./notification-content";
import {
  nextOutboxBackoffMs,
  OUTBOX_BATCH_SIZE,
  OUTBOX_STALE_PROCESSING_MS,
  sanitizeOutboxError,
  type SecurityNotificationAudience,
} from "./notification-policy";
import { recipientStillAuthorized } from "./notification-recipients";
import { recordSecurityEventBestEffort } from "./record-event";
import { systemSecurityContext } from "./request-context";

export type DeadLetterInspectionItem = {
  id: string;
  eventType: string;
  channel: string;
  audience: string;
  organizationId: string | null;
  churchId: string | null;
  attemptCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DeadLetterInspection = {
  count: number;
  oldestDeadLetterAt: string | null;
  oldestDeadLetterAgeSeconds: number | null;
  items: DeadLetterInspectionItem[];
};

export type OutboxWorkerResult = {
  claimed: number;
  delivered: number;
  retried: number;
  deadLettered: number;
  skippedUnauthorized: number;
  pending: number;
  retrying: number;
  deadLetter: number;
  oldestDeadLetterAt: string | null;
  oldestDeadLetterAgeSeconds: number | null;
  deadLetterItems: DeadLetterInspectionItem[];
};

type ClaimedOutboxRow = {
  id: string;
  security_event_id: string;
  recipient_user_id: string;
  channel: "in_app" | "email";
  event_type: string;
  audience: SecurityNotificationAudience;
  organization_id: string | null;
  church_id: string | null;
  attempt_count: number;
  max_attempts: number;
};

async function countByStatus(status: string): Promise<number> {
  const result = await getPool().query<{ count: string }>(
    `select count(*)::text as count from security_notification_outbox where status = $1`,
    [status]
  );
  return Number(result.rows[0]?.count ?? 0);
}

export async function inspectSecurityNotificationDeadLetters(input?: {
  limit?: number;
  now?: Date;
}): Promise<DeadLetterInspection> {
  const limit = Math.min(Math.max(input?.limit ?? 25, 1), 50);
  const now = input?.now ?? new Date();
  const summary = await getPool().query<{
    count: string;
    oldest: Date | null;
  }>(
    `select count(*)::text as count, min(updated_at) as oldest
     from security_notification_outbox
     where status = 'dead_letter'`
  );
  const count = Number(summary.rows[0]?.count ?? 0);
  const oldest = summary.rows[0]?.oldest ?? null;
  const oldestDeadLetterAt = oldest ? new Date(oldest).toISOString() : null;
  const oldestDeadLetterAgeSeconds =
    oldest == null
      ? null
      : Math.max(0, Math.floor((now.getTime() - new Date(oldest).getTime()) / 1000));

  const rows = await getPool().query<{
    id: string;
    event_type: string;
    channel: string;
    audience: string;
    organization_id: string | null;
    church_id: string | null;
    attempt_count: number;
    last_error: string | null;
    created_at: Date;
    updated_at: Date;
  }>(
    `select id, event_type, channel, audience, organization_id, church_id,
            attempt_count, last_error, created_at, updated_at
     from security_notification_outbox
     where status = 'dead_letter'
     order by updated_at asc, created_at asc
     limit $1`,
    [limit]
  );

  return {
    count,
    oldestDeadLetterAt,
    oldestDeadLetterAgeSeconds,
    items: rows.rows.map((row) => ({
      id: row.id,
      eventType: row.event_type,
      channel: row.channel,
      audience: row.audience,
      organizationId: row.organization_id,
      churchId: row.church_id,
      attemptCount: row.attempt_count,
      lastError: row.last_error,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    })),
  };
}

export async function claimSecurityNotificationBatch(input: {
  workerId: string;
  limit?: number;
  now?: Date;
}): Promise<ClaimedOutboxRow[]> {
  const limit = input.limit ?? OUTBOX_BATCH_SIZE;
  const now = input.now ?? new Date();
  const staleBefore = new Date(now.getTime() - OUTBOX_STALE_PROCESSING_MS);
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const claimed = await client.query<ClaimedOutboxRow>(
      `WITH next_items AS (
         SELECT id
         FROM security_notification_outbox
         WHERE (
           status IN ('pending', 'retryable_failure')
           AND next_attempt_at <= $1
         ) OR (
           status = 'processing'
           AND claimed_at IS NOT NULL
           AND claimed_at <= $2
         )
         ORDER BY next_attempt_at ASC, created_at ASC
         LIMIT $3
         FOR UPDATE SKIP LOCKED
       )
       UPDATE security_notification_outbox AS outbox
       SET status = 'processing',
           claimed_at = $1,
           claimed_by = $4,
           updated_at = $1
       FROM next_items
       WHERE outbox.id = next_items.id
       RETURNING outbox.id, outbox.security_event_id, outbox.recipient_user_id,
                 outbox.channel, outbox.event_type, outbox.audience,
                 outbox.organization_id, outbox.church_id, outbox.attempt_count,
                 outbox.max_attempts`,
      [now, staleBefore, limit, input.workerId]
    );
    await client.query("COMMIT");
    return claimed.rows;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function markDelivered(input: {
  id: string;
  providerMessageId?: string | null;
  inAppNotificationId?: string | null;
}) {
  await db
    .update(securityNotificationOutbox)
    .set({
      status: "delivered",
      deliveredAt: new Date(),
      providerMessageId: input.providerMessageId ?? null,
      inAppNotificationId: input.inAppNotificationId ?? null,
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(securityNotificationOutbox.id, input.id));
}

async function markFailure(row: ClaimedOutboxRow, error: string) {
  const attemptCount = row.attempt_count + 1;
  const dead = attemptCount >= row.max_attempts;
  await db
    .update(securityNotificationOutbox)
    .set({
      status: dead ? "dead_letter" : "retryable_failure",
      attemptCount,
      nextAttemptAt: new Date(Date.now() + nextOutboxBackoffMs(attemptCount)),
      lastError: sanitizeOutboxError(error),
      claimedAt: null,
      claimedBy: null,
      updatedAt: new Date(),
    })
    .where(eq(securityNotificationOutbox.id, row.id));

  if (dead) {
    await recordSecurityEventBestEffort(db, {
      eventType: "audit.notification.dead_letter",
      category: "audit",
      severity: "high",
      outcome: "failed",
      actor: { source: "system", systemActor: "system.cron" },
      organizationId: row.organization_id,
      churchId: row.church_id,
      entityType: "security_notification_outbox",
      entityId: row.id,
      metadata: {
        channel: row.channel,
        sourceEventType: row.event_type,
        attemptCount,
      },
      context: systemSecurityContext(),
    });
  }
  return dead;
}

async function deliverClaimedItem(row: ClaimedOutboxRow): Promise<"delivered" | "unauthorized"> {
  const authorized = await recipientStillAuthorized({
    userId: row.recipient_user_id,
    audience: row.audience,
    organizationId: row.organization_id,
    churchId: row.church_id,
  });
  if (!authorized) {
    await db
      .update(securityNotificationOutbox)
      .set({
        status: "dead_letter",
        lastError: "recipient_unauthorized",
        claimedAt: null,
        claimedBy: null,
        updatedAt: new Date(),
      })
      .where(eq(securityNotificationOutbox.id, row.id));
    return "unauthorized";
  }

  const [event] = await db
    .select()
    .from(securityEvents)
    .where(eq(securityEvents.id, row.security_event_id))
    .limit(1);
  if (!event) {
    throw new Error("originating security event is missing");
  }

  const [recipient] = await db
    .select({ email: users.email, firstName: users.firstName })
    .from(users)
    .where(eq(users.id, row.recipient_user_id))
    .limit(1);
  if (!recipient) {
    throw new Error("recipient is missing");
  }

  const [organization] = row.organization_id
    ? await db
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, row.organization_id))
        .limit(1)
    : [];
  const [church] = row.church_id
    ? await db
        .select({ name: churches.name })
        .from(churches)
        .where(eq(churches.id, row.church_id))
        .limit(1)
    : [];

  const content = buildSecurityNotificationContent({
    eventType: event.eventType,
    audience: row.audience,
    organizationName: organization?.name ?? null,
    churchName: church?.name ?? null,
    occurredAt: event.createdAt,
    severity: event.severity,
  });

  if (row.channel === "in_app") {
    if (!row.organization_id) {
      throw new Error("in-app delivery requires an organization");
    }
    const [existing] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, row.recipient_user_id),
          eq(notifications.contentId, row.id)
        )
      )
      .limit(1);
    if (existing) {
      await markDelivered({ id: row.id, inAppNotificationId: existing.id });
      return "delivered";
    }
    const [inserted] = await db
      .insert(notifications)
      .values({
        organizationId: row.organization_id,
        churchId: row.church_id,
        userId: row.recipient_user_id,
        type: "security",
        title: content.title,
        message: content.message,
        contentTitle: content.title,
        contentId: row.id,
      })
      .returning({ id: notifications.id });
    if (!inserted) throw new Error("in-app notification was not stored");
    await markDelivered({ id: row.id, inAppNotificationId: inserted.id });
    return "delivered";
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";
  const result = await sendEmail({
    to: recipient.email,
    subject: content.title,
    identity: row.audience === "billing_admin" ? "billing" : "security",
    templateId: "security-notification",
    userId: row.recipient_user_id,
    organizationId: row.organization_id ?? undefined,
    churchId: row.church_id ?? undefined,
    idempotencyKey: `security-outbox:${row.id}`,
    react: AdminNotificationEmail({
      title: content.title,
      summary: content.message,
      details: content.details,
      actionUrl: appUrl ? `${appUrl}${content.actionPath}` : undefined,
    }),
  });
  if (!result.success) {
    throw new Error(result.error || "email provider rejected the message");
  }
  await markDelivered({
    id: row.id,
    providerMessageId: result.id ?? null,
  });
  return "delivered";
}

export async function processSecurityNotificationOutbox(input?: {
  workerId?: string;
  limit?: number;
}): Promise<OutboxWorkerResult> {
  const workerId = input?.workerId ?? `worker-${process.pid}`;
  const claimed = await claimSecurityNotificationBatch({
    workerId,
    limit: input?.limit,
  });

  let delivered = 0;
  let retried = 0;
  let deadLettered = 0;
  let skippedUnauthorized = 0;

  for (const row of claimed) {
    try {
      const outcome = await deliverClaimedItem(row);
      if (outcome === "unauthorized") skippedUnauthorized += 1;
      else delivered += 1;
    } catch (error) {
      const dead = await markFailure(
        row,
        error instanceof Error ? error.message : "delivery failed"
      );
      if (dead) deadLettered += 1;
      else retried += 1;
    }
  }

  const deadLetters = await inspectSecurityNotificationDeadLetters();
  const result: OutboxWorkerResult = {
    claimed: claimed.length,
    delivered,
    retried,
    deadLettered,
    skippedUnauthorized,
    pending: await countByStatus("pending"),
    retrying: await countByStatus("retryable_failure"),
    deadLetter: deadLetters.count,
    oldestDeadLetterAt: deadLetters.oldestDeadLetterAt,
    oldestDeadLetterAgeSeconds: deadLetters.oldestDeadLetterAgeSeconds,
    deadLetterItems: deadLetters.items,
  };
  console.info("[security-notification-outbox]", {
    claimed: result.claimed,
    delivered: result.delivered,
    retried: result.retried,
    deadLettered: result.deadLettered,
    skippedUnauthorized: result.skippedUnauthorized,
    pending: result.pending,
    retrying: result.retrying,
    deadLetter: result.deadLetter,
    oldestDeadLetterAt: result.oldestDeadLetterAt,
    oldestDeadLetterAgeSeconds: result.oldestDeadLetterAgeSeconds,
  });
  return result;
}
