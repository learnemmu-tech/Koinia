import "server-only";

import { and, asc, eq, or, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  auditArchiveBatches,
  auditArchiveCursors,
  databaseAuditLog,
  securityEvents,
} from "@/db/schema";
import { recordSecurityEventBestEffort } from "./record-event";
import { systemSecurityContext } from "./request-context";
import {
  AUDIT_ARCHIVE_BATCH_SIZE,
  AUDIT_ARCHIVE_GENESIS_HASH,
  AUDIT_ARCHIVE_MAX_BATCHES_PER_RUN,
  AUDIT_ARCHIVE_PUT_ATTEMPTS,
  AUDIT_ARCHIVE_SOURCES,
  archiveManifestKey,
  archiveRecordsKey,
  buildArchiveManifest,
  buildArchiveRecord,
  canonicalJson,
  deterministicBatchKey,
  hashArchiveBatch,
  sha256Hex,
  verifyArchiveChain,
  type ArchiveRecord,
  type AuditArchiveSource,
} from "./audit-archive-hash";
import {
  resolveAuditArchiveStore,
  type AuditArchiveStore,
} from "./audit-archive-store";

type SourceRow = {
  id: string;
  occurredAt: Date;
  organizationId: string | null;
  churchId: string | null;
  eventType: string;
  metadata: Record<string, unknown>;
};

function sanitizeError(message: string): string {
  return message.replace(/[A-Z0-9]{16,}/g, "[redacted]").slice(0, 240);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function putWithRetry(
  store: AuditArchiveStore,
  key: string,
  body: string
): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= AUDIT_ARCHIVE_PUT_ATTEMPTS; attempt += 1) {
    try {
      const existing = await store.getObject(key);
      if (existing != null) {
        if (existing === body) return;
        throw new Error("Archive object already exists with different content.");
      }
      await store.putObject({
        key,
        body,
        contentType: "application/json",
      });
      return;
    } catch (error) {
      lastError = error;
      if (attempt < AUDIT_ARCHIVE_PUT_ATTEMPTS) {
        await sleep(50 * attempt);
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Archive write failed.");
}

async function loadCursor(source: AuditArchiveSource) {
  const [cursor] = await db
    .select()
    .from(auditArchiveCursors)
    .where(eq(auditArchiveCursors.source, source))
    .limit(1);
  if (!cursor) {
    throw new Error(`Missing archive cursor for ${source}.`);
  }
  return cursor;
}

async function loadPendingBatch(source: AuditArchiveSource) {
  const [batch] = await db
    .select()
    .from(auditArchiveBatches)
    .where(
      and(
        eq(auditArchiveBatches.source, source),
        or(
          eq(auditArchiveBatches.status, "pending"),
          eq(auditArchiveBatches.status, "failed")
        )
      )
    )
    .orderBy(asc(auditArchiveBatches.sequence))
    .limit(1);
  return batch ?? null;
}

async function loadSecurityEventRows(
  cursor: { lastOccurredAt: Date | null; lastRecordId: string | null },
  range?: { firstId: string; lastId: string }
): Promise<SourceRow[]> {
  const rows = await db
    .select({
      id: securityEvents.id,
      occurredAt: securityEvents.createdAt,
      organizationId: securityEvents.organizationId,
      churchId: securityEvents.churchId,
      eventType: securityEvents.eventType,
      metadata: securityEvents.metadata,
      category: securityEvents.category,
      severity: securityEvents.severity,
      outcome: securityEvents.outcome,
    })
    .from(securityEvents)
    .where(
      range
        ? and(
            sql`(${securityEvents.createdAt}, ${securityEvents.id}) >= (select created_at, id from security_events where id = ${range.firstId}::uuid)`,
            sql`(${securityEvents.createdAt}, ${securityEvents.id}) <= (select created_at, id from security_events where id = ${range.lastId}::uuid)`
          )
        : cursor.lastRecordId
          ? sql`(${securityEvents.createdAt}, ${securityEvents.id}) > (select created_at, id from security_events where id = ${cursor.lastRecordId}::uuid)`
          : sql`true`
    )
    .orderBy(asc(securityEvents.createdAt), asc(securityEvents.id))
    .limit(range ? 1000 : AUDIT_ARCHIVE_BATCH_SIZE);

  return rows.map((row) => ({
    id: row.id,
    occurredAt: row.occurredAt,
    organizationId: row.organizationId,
    churchId: row.churchId,
    eventType: row.eventType,
    metadata: {
      category: row.category,
      severity: row.severity,
      outcome: row.outcome,
      metadata: row.metadata,
    },
  }));
}

async function loadDatabaseAuditRows(
  cursor: { lastOccurredAt: Date | null; lastRecordId: string | null },
  range?: { firstId: string; lastId: string }
): Promise<SourceRow[]> {
  const rows = await db
    .select()
    .from(databaseAuditLog)
    .where(
      range
        ? and(
            sql`(${databaseAuditLog.occurredAt}, ${databaseAuditLog.id}) >= (select occurred_at, id from database_audit_log where id = ${range.firstId}::uuid)`,
            sql`(${databaseAuditLog.occurredAt}, ${databaseAuditLog.id}) <= (select occurred_at, id from database_audit_log where id = ${range.lastId}::uuid)`
          )
        : cursor.lastRecordId
          ? sql`(${databaseAuditLog.occurredAt}, ${databaseAuditLog.id}) > (select occurred_at, id from database_audit_log where id = ${cursor.lastRecordId}::uuid)`
          : sql`true`
    )
    .orderBy(asc(databaseAuditLog.occurredAt), asc(databaseAuditLog.id))
    .limit(range ? 1000 : AUDIT_ARCHIVE_BATCH_SIZE);

  return rows.map((row) => ({
    id: row.id,
    occurredAt: row.occurredAt,
    organizationId: row.organizationId,
    churchId: row.churchId,
    eventType: `${row.tableName}.${row.operation.toLowerCase()}`,
    metadata: {
      tableName: row.tableName,
      operation: row.operation,
      rowPk: row.rowPk,
      dbRole: row.dbRole,
      sessionRole: row.sessionRole,
      beforeHash: row.beforeHash,
      afterHash: row.afterHash,
      safeBefore: row.safeBefore,
      safeAfter: row.safeAfter,
    },
  }));
}

async function loadSourceRows(
  source: AuditArchiveSource,
  cursor: { lastOccurredAt: Date | null; lastRecordId: string | null },
  range?: { firstId: string; lastId: string }
): Promise<SourceRow[]> {
  return source === "security_events"
    ? loadSecurityEventRows(cursor, range)
    : loadDatabaseAuditRows(cursor, range);
}

function toArchiveRecords(
  source: AuditArchiveSource,
  rows: SourceRow[]
): ArchiveRecord[] {
  return rows.map((row) =>
    buildArchiveRecord({
      id: row.id,
      source,
      occurredAt: row.occurredAt.toISOString(),
      organizationId: row.organizationId,
      churchId: row.churchId,
      eventType: row.eventType,
      metadata: row.metadata,
    })
  );
}

async function exportPreparedBatch(
  store: AuditArchiveStore,
  batch: typeof auditArchiveBatches.$inferSelect
): Promise<void> {
  const rows = await loadSourceRows(
    batch.source as AuditArchiveSource,
    { lastOccurredAt: null, lastRecordId: null },
    {
      firstId: batch.firstRecordId,
      lastId: batch.lastRecordId,
    }
  );
  const records = toArchiveRecords(batch.source as AuditArchiveSource, rows);
  if (records.length !== batch.recordCount) {
    throw new Error("Pending archive batch record count no longer matches source rows.");
  }
  const recordsBody = canonicalJson(records);
  const batchHash = hashArchiveBatch(records);
  if (batchHash !== batch.batchHash) {
    throw new Error("Pending archive batch hash no longer matches source rows.");
  }
  const manifest = buildArchiveManifest({
    source: batch.source as AuditArchiveSource,
    sequence: batch.sequence,
    batchKey: batch.batchKey,
    firstRecordId: batch.firstRecordId,
    lastRecordId: batch.lastRecordId,
    firstOccurredAt: batch.firstOccurredAt.toISOString(),
    lastOccurredAt: batch.lastOccurredAt.toISOString(),
    recordCount: batch.recordCount,
    prevHash: batch.prevHash,
    batchHash: batch.batchHash,
    recordsKey: batch.recordsKey,
  });
  const manifestBody = canonicalJson(manifest);
  if (sha256Hex(manifestBody) !== batch.manifestHash) {
    throw new Error("Pending archive manifest hash no longer matches.");
  }

  await putWithRetry(store, batch.recordsKey, recordsBody);
  await putWithRetry(store, batch.manifestKey, manifestBody);

  await db
    .update(auditArchiveBatches)
    .set({
      status: "exported",
      s3Bucket: store.bucket,
      lastError: null,
      exportedAt: new Date(),
      attemptCount: batch.attemptCount + 1,
    })
    .where(eq(auditArchiveBatches.id, batch.id));

  await db
    .update(auditArchiveCursors)
    .set({
      lastOccurredAt: batch.lastOccurredAt,
      lastRecordId: batch.lastRecordId,
      lastSequence: batch.sequence,
      lastBatchHash: batch.batchHash,
      updatedAt: new Date(),
    })
    .where(eq(auditArchiveCursors.source, batch.source));
}

async function createPendingBatch(source: AuditArchiveSource) {
  const cursor = await loadCursor(source);
  const rows = await loadSourceRows(source, cursor);
  if (rows.length === 0) return null;

  const records = toArchiveRecords(source, rows);
  const sequence = cursor.lastSequence + 1;
  const prevHash = cursor.lastBatchHash || AUDIT_ARCHIVE_GENESIS_HASH;
  const first = rows[0];
  const last = rows[rows.length - 1];
  const batchKey = deterministicBatchKey({
    source,
    sequence,
    firstRecordId: first.id,
    lastRecordId: last.id,
    recordCount: records.length,
    prevHash,
  });
  const recordsKey = archiveRecordsKey(source, sequence, batchKey);
  const manifestKey = archiveManifestKey(source, sequence, batchKey);
  const batchHash = hashArchiveBatch(records);
  const manifest = buildArchiveManifest({
    source,
    sequence,
    batchKey,
    firstRecordId: first.id,
    lastRecordId: last.id,
    firstOccurredAt: first.occurredAt.toISOString(),
    lastOccurredAt: last.occurredAt.toISOString(),
    recordCount: records.length,
    prevHash,
    batchHash,
    recordsKey,
  });
  const manifestHash = sha256Hex(canonicalJson(manifest));

  const [inserted] = await db
    .insert(auditArchiveBatches)
    .values({
      batchKey,
      source,
      sequence,
      firstRecordId: first.id,
      lastRecordId: last.id,
      firstOccurredAt: first.occurredAt,
      lastOccurredAt: last.occurredAt,
      recordCount: records.length,
      prevHash,
      batchHash,
      manifestHash,
      recordsKey,
      manifestKey,
      status: "pending",
    })
    .onConflictDoNothing({ target: auditArchiveBatches.batchKey })
    .returning();

  if (inserted) return inserted;
  return loadPendingBatch(source);
}

async function markBatchFailed(
  batchId: string,
  attemptCount: number,
  error: unknown
): Promise<void> {
  const message = sanitizeError(
    error instanceof Error ? error.message : "Archive export failed."
  );
  await db
    .update(auditArchiveBatches)
    .set({
      status: "failed",
      lastError: message,
      attemptCount: attemptCount + 1,
    })
    .where(eq(auditArchiveBatches.id, batchId));
}

export async function exportAuditArchive(input?: {
  store?: AuditArchiveStore | null;
}): Promise<{
  configured: boolean;
  exported: number;
  failed: number;
  skipped: number;
}> {
  const store = resolveAuditArchiveStore(input?.store);
  if (!store) {
    await recordSecurityEventBestEffort(db, {
      eventType: "audit.archive.not_configured",
      category: "audit",
      severity: "important",
      outcome: "failed",
      actor: { source: "system", systemActor: "system.cron" },
      metadata: { reason: "archive_not_configured" },
      context: systemSecurityContext(),
    });
    return { configured: false, exported: 0, failed: 0, skipped: 0 };
  }

  let exported = 0;
  let failed = 0;
  for (const source of AUDIT_ARCHIVE_SOURCES) {
    for (let i = 0; i < AUDIT_ARCHIVE_MAX_BATCHES_PER_RUN; i += 1) {
      const pending = (await loadPendingBatch(source)) ?? (await createPendingBatch(source));
      if (!pending) break;
      try {
        await exportPreparedBatch(store, pending);
        exported += 1;
      } catch (error) {
        failed += 1;
        await markBatchFailed(pending.id, pending.attemptCount, error);
        await recordSecurityEventBestEffort(db, {
          eventType: "audit.archive.export_failed",
          category: "audit",
          severity: "high",
          outcome: "failed",
          actor: { source: "system", systemActor: "system.cron" },
          metadata: {
            source,
            sequence: pending.sequence,
            reason: sanitizeError(
              error instanceof Error ? error.message : "export failed"
            ),
          },
          context: systemSecurityContext(),
        });
        break;
      }
    }
  }

  return { configured: true, exported, failed, skipped: 0 };
}

export async function verifyAuditArchive(input?: {
  store?: AuditArchiveStore | null;
}): Promise<{
  configured: boolean;
  ok: boolean;
  issues: number;
}> {
  const store = resolveAuditArchiveStore(input?.store);
  if (!store) {
    await recordSecurityEventBestEffort(db, {
      eventType: "audit.archive.not_configured",
      category: "audit",
      severity: "important",
      outcome: "failed",
      actor: { source: "system", systemActor: "system.cron" },
      metadata: { reason: "archive_not_configured", job: "verify" },
      context: systemSecurityContext(),
    });
    return { configured: false, ok: false, issues: 1 };
  }

  let issueCount = 0;
  for (const source of AUDIT_ARCHIVE_SOURCES) {
    const batches = await db
      .select()
      .from(auditArchiveBatches)
      .where(
        and(
          eq(auditArchiveBatches.source, source),
          eq(auditArchiveBatches.status, "exported")
        )
      )
      .orderBy(asc(auditArchiveBatches.sequence));

    const pending = await db
      .select({ sequence: auditArchiveBatches.sequence })
      .from(auditArchiveBatches)
      .where(
        and(
          eq(auditArchiveBatches.source, source),
          or(
            eq(auditArchiveBatches.status, "pending"),
            eq(auditArchiveBatches.status, "failed")
          )
        )
      );
    if (pending.length > 0) {
      issueCount += pending.length;
      await recordSecurityEventBestEffort(db, {
        eventType: "audit.archive.missing_batch",
        category: "audit",
        severity: "critical",
        outcome: "detected",
        actor: { source: "system", systemActor: "system.cron" },
        metadata: { source, pending: pending.length },
        context: systemSecurityContext(),
      });
    }

    const inspected = [];
    for (const batch of batches) {
      let recordsBody: string | null = null;
      let manifestBody: string | null = null;
      let recordsExist = false;
      let manifestExist = false;
      try {
        recordsExist = await store.headObject(batch.recordsKey);
        manifestExist = await store.headObject(batch.manifestKey);
        if (recordsExist) recordsBody = await store.getObject(batch.recordsKey);
        if (manifestExist) manifestBody = await store.getObject(batch.manifestKey);
      } catch (error) {
        issueCount += 1;
        await recordSecurityEventBestEffort(db, {
          eventType: "audit.archive.integrity_failed",
          category: "audit",
          severity: "critical",
          outcome: "failed",
          actor: { source: "system", systemActor: "system.cron" },
          metadata: {
            source,
            sequence: batch.sequence,
            reason: sanitizeError(
              error instanceof Error ? error.message : "archive read failed"
            ),
          },
          context: systemSecurityContext(),
        });
        continue;
      }
      inspected.push({
        batchKey: batch.batchKey,
        sequence: batch.sequence,
        recordCount: batch.recordCount,
        prevHash: batch.prevHash,
        batchHash: batch.batchHash,
        manifestHash: batch.manifestHash,
        recordsKey: batch.recordsKey,
        manifestKey: batch.manifestKey,
        recordsBody,
        manifestBody,
        recordsExist,
        manifestExist,
      });
    }

    const issues = verifyArchiveChain({ source, batches: inspected });
    if (issues.length > 0) {
      issueCount += issues.length;
      await recordSecurityEventBestEffort(db, {
        eventType: "audit.archive.integrity_failed",
        category: "audit",
        severity: "critical",
        outcome: "detected",
        actor: { source: "system", systemActor: "system.cron" },
        metadata: {
          source,
          issueCount: issues.length,
          codes: [...new Set(issues.map((issue) => issue.code))],
        },
        context: systemSecurityContext(),
      });
    }
  }

  return { configured: true, ok: issueCount === 0, issues: issueCount };
}
