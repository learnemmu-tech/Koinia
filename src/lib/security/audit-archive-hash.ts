import { createHash } from "node:crypto";

export const AUDIT_ARCHIVE_GENESIS_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

export const AUDIT_ARCHIVE_SOURCES = [
  "security_events",
  "database_audit_log",
] as const;

export type AuditArchiveSource = (typeof AUDIT_ARCHIVE_SOURCES)[number];

export const AUDIT_ARCHIVE_BATCH_SIZE = 100;
export const AUDIT_ARCHIVE_MAX_BATCHES_PER_RUN = 10;
export const AUDIT_ARCHIVE_PUT_ATTEMPTS = 3;

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries
    .map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`)
    .join(",")}}`;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashCanonical(value: unknown): string {
  return sha256Hex(canonicalJson(value));
}

export function deterministicBatchKey(input: {
  source: string;
  sequence: number;
  firstRecordId: string;
  lastRecordId: string;
  recordCount: number;
  prevHash: string;
}): string {
  return sha256Hex(
    [
      input.source,
      String(input.sequence),
      input.firstRecordId,
      input.lastRecordId,
      String(input.recordCount),
      input.prevHash,
    ].join("|")
  );
}

export function archiveRecordsKey(source: string, sequence: number, batchKey: string): string {
  return `audit/v1/${source}/${String(sequence).padStart(8, "0")}-${batchKey}.records.json`;
}

export function archiveManifestKey(source: string, sequence: number, batchKey: string): string {
  return `audit/v1/${source}/${String(sequence).padStart(8, "0")}-${batchKey}.manifest.json`;
}

export type ArchiveRecord = {
  id: string;
  source: AuditArchiveSource;
  occurredAt: string;
  organizationId: string | null;
  churchId: string | null;
  eventType: string;
  metadata: Record<string, unknown>;
  integrityHash: string;
};

export type ArchiveManifest = {
  version: 1;
  source: AuditArchiveSource;
  sequence: number;
  batchKey: string;
  firstRecordId: string;
  lastRecordId: string;
  firstOccurredAt: string;
  lastOccurredAt: string;
  recordCount: number;
  prevHash: string;
  batchHash: string;
  recordsKey: string;
};

export function buildArchiveRecord(
  input: Omit<ArchiveRecord, "integrityHash">
): ArchiveRecord {
  const integrityHash = hashCanonical(input);
  return { ...input, integrityHash };
}

export function hashArchiveBatch(records: ArchiveRecord[]): string {
  return hashCanonical(records);
}

export function buildArchiveManifest(
  input: Omit<ArchiveManifest, "version">
): ArchiveManifest {
  return { version: 1, ...input };
}

export type ArchiveVerificationIssue = {
  code:
    | "missing_sequence"
    | "duplicate_batch"
    | "duplicate_sequence"
    | "manifest_hash_mismatch"
    | "batch_hash_mismatch"
    | "record_count_mismatch"
    | "hash_chain_break"
    | "missing_object"
    | "altered_object"
    | "cursor_mismatch";
  source: string;
  sequence?: number;
  detail: string;
};

export function verifyArchiveChain(input: {
  source: string;
  batches: Array<{
    batchKey: string;
    sequence: number;
    recordCount: number;
    prevHash: string;
    batchHash: string;
    manifestHash: string;
    recordsKey: string;
    manifestKey: string;
    recordsBody?: string | null;
    manifestBody?: string | null;
    recordsExist: boolean;
    manifestExist: boolean;
  }>;
}): ArchiveVerificationIssue[] {
  const issues: ArchiveVerificationIssue[] = [];
  const seenKeys = new Set<string>();
  const seenSequences = new Set<number>();
  const ordered = [...input.batches].sort((a, b) => a.sequence - b.sequence);
  let expectedPrev = AUDIT_ARCHIVE_GENESIS_HASH;
  let expectedSequence = 1;

  for (const batch of ordered) {
    if (seenKeys.has(batch.batchKey)) {
      issues.push({
        code: "duplicate_batch",
        source: input.source,
        sequence: batch.sequence,
        detail: "Duplicate batch identifier.",
      });
    }
    seenKeys.add(batch.batchKey);

    if (seenSequences.has(batch.sequence)) {
      issues.push({
        code: "duplicate_sequence",
        source: input.source,
        sequence: batch.sequence,
        detail: "Duplicate export sequence.",
      });
    }
    seenSequences.add(batch.sequence);

    if (batch.sequence !== expectedSequence) {
      issues.push({
        code: "missing_sequence",
        source: input.source,
        sequence: expectedSequence,
        detail: `Expected sequence ${expectedSequence} but found ${batch.sequence}.`,
      });
      expectedSequence = batch.sequence;
    }

    if (!batch.recordsExist || !batch.manifestExist) {
      issues.push({
        code: "missing_object",
        source: input.source,
        sequence: batch.sequence,
        detail: "Archive object is missing.",
      });
    }

    if (batch.recordsBody != null) {
      let records: unknown = null;
      try {
        records = JSON.parse(batch.recordsBody) as unknown;
      } catch {
        issues.push({
          code: "altered_object",
          source: input.source,
          sequence: batch.sequence,
          detail: "Archive records object is not valid JSON.",
        });
      }
      if (records != null && !Array.isArray(records)) {
        issues.push({
          code: "altered_object",
          source: input.source,
          sequence: batch.sequence,
          detail: "Archive records object is not a record array.",
        });
      } else if (Array.isArray(records)) {
        if (records.length !== batch.recordCount) {
          issues.push({
            code: "record_count_mismatch",
            source: input.source,
            sequence: batch.sequence,
            detail: "Archive record count does not match the manifest.",
          });
        }
        const computed = hashArchiveBatch(records as ArchiveRecord[]);
        if (computed !== batch.batchHash) {
          issues.push({
            code: "batch_hash_mismatch",
            source: input.source,
            sequence: batch.sequence,
            detail: "Archive batch hash does not match the stored records.",
          });
        }
      }
    }

    if (batch.manifestBody != null) {
      const computedManifest = sha256Hex(batch.manifestBody);
      if (computedManifest !== batch.manifestHash) {
        issues.push({
          code: "manifest_hash_mismatch",
          source: input.source,
          sequence: batch.sequence,
          detail: "Manifest hash does not match the stored manifest.",
        });
      }
    }

    if (batch.prevHash !== expectedPrev) {
      issues.push({
        code: "hash_chain_break",
        source: input.source,
        sequence: batch.sequence,
        detail: "Hash chain previous hash does not match.",
      });
    }

    expectedPrev = batch.batchHash;
    expectedSequence = batch.sequence + 1;
  }

  return issues;
}
