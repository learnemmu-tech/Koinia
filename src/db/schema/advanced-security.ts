import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { churches, users } from "./tenants";
import { securityEvents } from "./security-events";

export const financialChangeRequests = pgTable(
  "financial_change_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    churchId: uuid("church_id").notNull(),
    changeType: text("change_type").notNull(),
    status: text("status").notNull().default("pending"),
    requestedByUserId: uuid("requested_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    decidedByUserId: uuid("decided_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    payloadCiphertext: text("payload_ciphertext").notNull(),
    payloadHash: text("payload_hash").notNull(),
    confirmationSummary: text("confirmation_summary").notNull(),
    singleAdminException: boolean("single_admin_exception").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true, mode: "date" }),
    executedAt: timestamp("executed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    foreignKey({
      columns: [table.churchId, table.organizationId],
      foreignColumns: [churches.id, churches.organizationId],
      name: "financial_change_requests_church_organization_fk",
    }).onDelete("cascade"),
    check(
      "financial_change_requests_change_type_check",
      sql`${table.changeType} in ('bank_transfer','upi_id','upi_qr','qr_remove','offline')`
    ),
    check(
      "financial_change_requests_status_check",
      sql`${table.status} in ('pending','approved','rejected','expired','executed','cancelled')`
    ),
    uniqueIndex("financial_change_requests_church_pending_unique")
      .on(table.churchId)
      .where(sql`${table.status} = 'pending'`),
    index("financial_change_requests_church_id_status_idx").on(
      table.churchId,
      table.status
    ),
    index("financial_change_requests_expires_at_idx").on(table.expiresAt),
  ]
);

export const securityIncidents = pgTable(
  "security_incidents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    classification: text("classification").notNull(),
    severity: text("severity").notNull(),
    status: text("status").notNull().default("open"),
    organizationId: uuid("organization_id"),
    churchId: uuid("church_id"),
    assignedUserId: uuid("assigned_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    containmentGuidance: text("containment_guidance"),
    evidenceGuidance: text("evidence_guidance"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    check(
      "security_incidents_classification_check",
      sql`${table.classification} in ('authentication','authorization','financial','webhook','infrastructure','other')`
    ),
    check(
      "security_incidents_severity_check",
      sql`${table.severity} in ('important','high','critical')`
    ),
    check(
      "security_incidents_status_check",
      sql`${table.status} in ('open','investigating','contained','closed')`
    ),
    index("security_incidents_status_created_at_idx").on(table.status, table.createdAt),
    index("security_incidents_church_id_idx").on(table.churchId),
    index("security_incidents_organization_id_idx").on(table.organizationId),
  ]
);

export const securityIncidentEvents = pgTable(
  "security_incident_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => securityIncidents.id, { onDelete: "cascade" }),
    securityEventId: uuid("security_event_id")
      .notNull()
      .references(() => securityEvents.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("security_incident_events_incident_event_unique").on(
      table.incidentId,
      table.securityEventId
    ),
  ]
);

export const securityIncidentNotes = pgTable(
  "security_incident_notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => securityIncidents.id, { onDelete: "cascade" }),
    authorUserId: uuid("author_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    kind: text("kind").notNull().default("note"),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "security_incident_notes_kind_check",
      sql`${table.kind} in ('note','status','assignment')`
    ),
    index("security_incident_notes_incident_id_created_at_idx").on(
      table.incidentId,
      table.createdAt
    ),
  ]
);
