import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { securityEvents } from "./security-events";
import { users } from "./tenants";

export const securityNotificationOutbox = pgTable(
  "security_notification_outbox",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    securityEventId: uuid("security_event_id")
      .notNull()
      .references(() => securityEvents.id, { onDelete: "cascade" }),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    eventType: text("event_type").notNull(),
    audience: text("audience").notNull(),
    organizationId: uuid("organization_id"),
    churchId: uuid("church_id"),
    status: text("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(8),
    nextAttemptAt: timestamp("next_attempt_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    claimedAt: timestamp("claimed_at", { withTimezone: true, mode: "date" }),
    claimedBy: text("claimed_by"),
    lastError: text("last_error"),
    providerMessageId: text("provider_message_id"),
    inAppNotificationId: uuid("in_app_notification_id"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("security_notification_outbox_event_recipient_channel_unique").on(
      table.securityEventId,
      table.recipientUserId,
      table.channel
    ),
    check(
      "security_notification_outbox_channel_check",
      sql`${table.channel} in ('in_app','email')`
    ),
    check(
      "security_notification_outbox_audience_check",
      sql`${table.audience} in ('church_admin','billing_admin','super_admin')`
    ),
    check(
      "security_notification_outbox_status_check",
      sql`${table.status} in ('pending','processing','delivered','retryable_failure','dead_letter')`
    ),
    index("security_notification_outbox_status_next_attempt_idx").on(
      table.status,
      table.nextAttemptAt
    ),
    index("security_notification_outbox_claimed_at_idx").on(table.claimedAt),
    index("security_notification_outbox_organization_id_idx").on(
      table.organizationId
    ),
  ]
);
