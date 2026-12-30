import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./tenants";

export const securityEvents = pgTable(
  "security_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventType: text("event_type").notNull(),
    category: text("category").notNull(),
    severity: text("severity").notNull(),
    outcome: text("outcome").notNull(),
    actorKind: text("actor_kind").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorRole: text("actor_role"),
    systemActor: text("system_actor"),
    organizationId: uuid("organization_id"),
    churchId: uuid("church_id"),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    correlationId: text("correlation_id").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    metadata: jsonb("metadata").notNull().default(sql`'{}'::jsonb`),
    beforeHash: text("before_hash"),
    afterHash: text("after_hash"),
    webhookProvider: text("webhook_provider"),
    webhookEventId: text("webhook_event_id"),
    webhookSignatureValid: boolean("webhook_signature_valid"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "security_events_category_check",
      sql`${table.category} in ('donation','receiving_details','subscription','payment','refund','dispute','authentication','authorization','admin','storage','webhook','database','audit','infrastructure')`
    ),
    check(
      "security_events_severity_check",
      sql`${table.severity} in ('routine','important','high','critical')`
    ),
    check(
      "security_events_outcome_check",
      sql`${table.outcome} in ('success','denied','failed','detected')`
    ),
    check(
      "security_events_actor_kind_check",
      sql`${table.actorKind} in ('user','system','anonymous')`
    ),
    index("security_events_created_at_idx").on(table.createdAt),
    index("security_events_organization_id_created_at_idx").on(
      table.organizationId,
      table.createdAt
    ),
    index("security_events_church_id_created_at_idx").on(
      table.churchId,
      table.createdAt
    ),
    index("security_events_actor_user_id_created_at_idx").on(
      table.actorUserId,
      table.createdAt
    ),
    index("security_events_category_created_at_idx").on(
      table.category,
      table.createdAt
    ),
    index("security_events_correlation_id_idx").on(table.correlationId),
    index("security_events_entity_type_entity_id_idx").on(
      table.entityType,
      table.entityId
    ),
    index("security_events_severity_created_at_idx").on(
      table.severity,
      table.createdAt
    ),
    index("security_events_event_type_created_at_idx").on(
      table.eventType,
      table.createdAt
    ),
    index("security_events_outcome_created_at_idx").on(
      table.outcome,
      table.createdAt
    ),
  ]
);
