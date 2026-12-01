import {
  index,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { pgTable } from "drizzle-orm/pg-core";

import { churches, organizations, users } from "./tenants";

export const emailMessages = pgTable(
  "email_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    recipient: text("recipient").notNull(),
    sender: text("sender").notNull(),
    subject: text("subject").notNull(),
    templateId: text("template_id"),
    identityKey: text("identity_key").notNull().default("notifications"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    churchId: uuid("church_id").references(() => churches.id, {
      onDelete: "set null",
    }),
    provider: text("provider").notNull().default("resend"),
    providerMessageId: text("provider_message_id"),
    status: text("status").notNull().default("queued"),
    error: text("error"),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    submittedAt: timestamp("submitted_at", { withTimezone: true, mode: "date" }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true, mode: "date" }),
    failedAt: timestamp("failed_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("email_messages_idempotency_key_uidx").on(table.idempotencyKey),
    uniqueIndex("email_messages_provider_message_id_uidx").on(
      table.providerMessageId
    ),
    index("email_messages_organization_id_idx").on(table.organizationId),
    index("email_messages_status_idx").on(table.status),
    index("email_messages_created_at_idx").on(table.createdAt),
  ]
);

export const emailWebhookEvents = pgTable(
  "email_webhook_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    provider: text("provider").notNull().default("resend"),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    providerMessageId: text("provider_message_id"),
    receivedAt: timestamp("received_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("email_webhook_events_provider_event_id_uidx").on(
      table.provider,
      table.eventId
    ),
    index("email_webhook_events_provider_message_id_idx").on(
      table.providerMessageId
    ),
  ]
);
