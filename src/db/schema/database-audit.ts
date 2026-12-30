import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const databaseAuditLog = pgTable(
  "database_audit_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tableName: text("table_name").notNull(),
    operation: text("operation").notNull(),
    rowPk: text("row_pk").notNull(),
    organizationId: uuid("organization_id"),
    churchId: uuid("church_id"),
    dbRole: text("db_role").notNull(),
    sessionRole: text("session_role").notNull(),
    applicationName: text("application_name"),
    clientAddr: text("client_addr"),
    txid: bigint("txid", { mode: "number" }).notNull(),
    beforeHash: text("before_hash"),
    afterHash: text("after_hash"),
    safeBefore: jsonb("safe_before"),
    safeAfter: jsonb("safe_after"),
    occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "database_audit_log_operation_check",
      sql`${table.operation} in ('INSERT','UPDATE','DELETE')`
    ),
    index("database_audit_log_occurred_at_id_idx").on(table.occurredAt, table.id),
    index("database_audit_log_table_occurred_at_idx").on(
      table.tableName,
      table.occurredAt
    ),
    index("database_audit_log_organization_id_idx").on(
      table.organizationId,
      table.occurredAt
    ),
  ]
);

export const auditArchiveBatches = pgTable(
  "audit_archive_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    batchKey: text("batch_key").notNull(),
    source: text("source").notNull(),
    sequence: integer("sequence").notNull(),
    firstRecordId: uuid("first_record_id").notNull(),
    lastRecordId: uuid("last_record_id").notNull(),
    firstOccurredAt: timestamp("first_occurred_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    lastOccurredAt: timestamp("last_occurred_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    recordCount: integer("record_count").notNull(),
    prevHash: text("prev_hash").notNull(),
    batchHash: text("batch_hash").notNull(),
    manifestHash: text("manifest_hash").notNull(),
    s3Bucket: text("s3_bucket"),
    recordsKey: text("records_key").notNull(),
    manifestKey: text("manifest_key").notNull(),
    status: text("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    exportedAt: timestamp("exported_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("audit_archive_batches_batch_key_unique").on(table.batchKey),
    uniqueIndex("audit_archive_batches_source_sequence_unique").on(
      table.source,
      table.sequence
    ),
    check(
      "audit_archive_batches_source_check",
      sql`${table.source} in ('security_events','database_audit_log')`
    ),
    check(
      "audit_archive_batches_status_check",
      sql`${table.status} in ('pending','exported','failed')`
    ),
    index("audit_archive_batches_status_idx").on(table.status, table.createdAt),
  ]
);

export const auditArchiveCursors = pgTable(
  "audit_archive_cursors",
  {
    source: text("source").primaryKey(),
    lastOccurredAt: timestamp("last_occurred_at", {
      withTimezone: true,
      mode: "date",
    }),
    lastRecordId: uuid("last_record_id"),
    lastSequence: integer("last_sequence").notNull().default(0),
    lastBatchHash: text("last_batch_hash")
      .notNull()
      .default("0000000000000000000000000000000000000000000000000000000000000000"),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "audit_archive_cursors_source_check",
      sql`${table.source} in ('security_events','database_audit_log')`
    ),
  ]
);
