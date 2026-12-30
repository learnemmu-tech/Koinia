import "server-only";

import { db } from "@/db";
import { securityNotificationOutbox } from "@/db/schema";

import {
  audiencesForSecurityEvent,
  OUTBOX_MAX_ATTEMPTS,
  SECURITY_NOTIFICATION_CHANNELS,
} from "./notification-policy";
import { resolveSecurityNotificationRecipients } from "./notification-recipients";

type OutboxWriter = Pick<typeof db, "insert" | "select">;

export async function enqueueSecurityNotifications(
  executor: OutboxWriter,
  event: {
    id: string;
    eventType: string;
    severity: string;
    organizationId?: string | null;
    churchId?: string | null;
  }
): Promise<number> {
  const audiences = audiencesForSecurityEvent({
    eventType: event.eventType,
    severity: event.severity,
    churchId: event.churchId,
    organizationId: event.organizationId,
  });
  if (audiences.length === 0) return 0;

  const recipients = await resolveSecurityNotificationRecipients({
    audiences,
    eventType: event.eventType,
    organizationId: event.organizationId,
    churchId: event.churchId,
  });
  if (recipients.length === 0) return 0;

  const values = recipients.flatMap((recipient) =>
    SECURITY_NOTIFICATION_CHANNELS.filter(
      (channel) => channel !== "in_app" || Boolean(event.organizationId)
    ).map((channel) => ({
      securityEventId: event.id,
      recipientUserId: recipient.userId,
      channel,
      eventType: event.eventType,
      audience: recipient.audience,
      organizationId: event.organizationId ?? null,
      churchId:
        recipient.audience === "church_admin"
          ? (recipient.churchId ?? event.churchId ?? null)
          : (event.churchId ?? null),
      status: "pending" as const,
      maxAttempts: OUTBOX_MAX_ATTEMPTS,
    }))
  );
  if (values.length === 0) return 0;

  const inserted = await executor
    .insert(securityNotificationOutbox)
    .values(values)
    .onConflictDoNothing({
      target: [
        securityNotificationOutbox.securityEventId,
        securityNotificationOutbox.recipientUserId,
        securityNotificationOutbox.channel,
      ],
    })
    .returning({ id: securityNotificationOutbox.id });
  return inserted.length;
}

export async function recoverMissingSecurityNotifications(limit = 50): Promise<number> {
  const { securityEvents, securityNotificationOutbox } = await import("@/db/schema");
  const { desc, eq, isNull } = await import("drizzle-orm");
  const missing = await db
    .select({
      id: securityEvents.id,
      eventType: securityEvents.eventType,
      severity: securityEvents.severity,
      organizationId: securityEvents.organizationId,
      churchId: securityEvents.churchId,
    })
    .from(securityEvents)
    .leftJoin(
      securityNotificationOutbox,
      eq(securityNotificationOutbox.securityEventId, securityEvents.id)
    )
    .where(isNull(securityNotificationOutbox.id))
    .orderBy(desc(securityEvents.createdAt))
    .limit(limit);

  let recovered = 0;
  for (const event of missing) {
    const audiences = audiencesForSecurityEvent({
      eventType: event.eventType,
      severity: event.severity,
      churchId: event.churchId,
      organizationId: event.organizationId,
    });
    if (audiences.length === 0) continue;
    try {
      recovered += await enqueueSecurityNotifications(db, event);
    } catch (error) {
      console.error("[security-notification] recovery enqueue failed", {
        eventId: event.id,
        message: error instanceof Error ? error.message : "unknown",
      });
    }
  }
  return recovered;
}

export async function enqueueSecurityNotificationsForEventId(eventId: string) {
  const { securityEvents } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const [event] = await db
    .select({
      id: securityEvents.id,
      eventType: securityEvents.eventType,
      severity: securityEvents.severity,
      organizationId: securityEvents.organizationId,
      churchId: securityEvents.churchId,
    })
    .from(securityEvents)
    .where(eq(securityEvents.id, eventId))
    .limit(1);
  if (!event) return 0;
  return enqueueSecurityNotifications(db, event);
}
