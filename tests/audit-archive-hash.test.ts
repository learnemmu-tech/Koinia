import assert from "node:assert/strict";
import test from "node:test";

import {
  AUDIT_ARCHIVE_GENESIS_HASH,
  archiveManifestKey,
  archiveRecordsKey,
  buildArchiveManifest,
  buildArchiveRecord,
  canonicalJson,
  deterministicBatchKey,
  hashArchiveBatch,
  sha256Hex,
  verifyArchiveChain,
} from "../src/lib/security/audit-archive-hash.ts";
import { readAuditArchiveConfig } from "../src/lib/security/audit-archive-store.ts";

test("archive hashes and manifests are deterministic", () => {
  const record = buildArchiveRecord({
    id: "11111111-1111-4111-8111-111111111111",
    source: "security_events",
    occurredAt: "2026-12-30T00:00:00.000Z",
    organizationId: null,
    churchId: null,
    eventType: "donation.verified",
    metadata: { amount: "10.00" },
  });
  const batchHash = hashArchiveBatch([record]);
  const batchKey = deterministicBatchKey({
    source: "security_events",
    sequence: 1,
    firstRecordId: record.id,
    lastRecordId: record.id,
    recordCount: 1,
    prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
  });
  const manifest = buildArchiveManifest({
    source: "security_events",
    sequence: 1,
    batchKey,
    firstRecordId: record.id,
    lastRecordId: record.id,
    firstOccurredAt: record.occurredAt,
    lastOccurredAt: record.occurredAt,
    recordCount: 1,
    prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
    batchHash,
    recordsKey: archiveRecordsKey("security_events", 1, batchKey),
  });
  const body = canonicalJson(manifest);
  assert.equal(sha256Hex(body), sha256Hex(canonicalJson(manifest)));
  assert.equal(batchKey, deterministicBatchKey({
    source: "security_events",
    sequence: 1,
    firstRecordId: record.id,
    lastRecordId: record.id,
    recordCount: 1,
    prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
  }));
  assert.equal(
    archiveManifestKey("security_events", 1, batchKey).includes(batchKey),
    true
  );
});

test("verification detects missing, duplicated, and altered archive batches", () => {
  const record = buildArchiveRecord({
    id: "11111111-1111-4111-8111-111111111111",
    source: "security_events",
    occurredAt: "2026-12-30T00:00:00.000Z",
    organizationId: null,
    churchId: null,
    eventType: "donation.verified",
    metadata: { amount: "10.00" },
  });
  const recordsBody = canonicalJson([record]);
  const batchHash = hashArchiveBatch([record]);
  const batchKey = deterministicBatchKey({
    source: "security_events",
    sequence: 1,
    firstRecordId: record.id,
    lastRecordId: record.id,
    recordCount: 1,
    prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
  });
  const manifest = canonicalJson(
    buildArchiveManifest({
      source: "security_events",
      sequence: 1,
      batchKey,
      firstRecordId: record.id,
      lastRecordId: record.id,
      firstOccurredAt: record.occurredAt,
      lastOccurredAt: record.occurredAt,
      recordCount: 1,
      prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
      batchHash,
      recordsKey: archiveRecordsKey("security_events", 1, batchKey),
    })
  );

  const healthy = verifyArchiveChain({
    source: "security_events",
    batches: [
      {
        batchKey,
        sequence: 1,
        recordCount: 1,
        prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
        batchHash,
        manifestHash: sha256Hex(manifest),
        recordsKey: "records",
        manifestKey: "manifest",
        recordsBody,
        manifestBody: manifest,
        recordsExist: true,
        manifestExist: true,
      },
    ],
  });
  assert.deepEqual(healthy, []);

  const missing = verifyArchiveChain({
    source: "security_events",
    batches: [
      {
        batchKey,
        sequence: 2,
        recordCount: 1,
        prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
        batchHash,
        manifestHash: sha256Hex(manifest),
        recordsKey: "records",
        manifestKey: "manifest",
        recordsBody,
        manifestBody: manifest,
        recordsExist: false,
        manifestExist: true,
      },
    ],
  });
  assert.equal(missing.some((issue) => issue.code === "missing_sequence"), true);
  assert.equal(missing.some((issue) => issue.code === "missing_object"), true);

  const duplicated = verifyArchiveChain({
    source: "security_events",
    batches: [
      {
        batchKey,
        sequence: 1,
        recordCount: 1,
        prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
        batchHash,
        manifestHash: sha256Hex(manifest),
        recordsKey: "records",
        manifestKey: "manifest",
        recordsBody,
        manifestBody: manifest,
        recordsExist: true,
        manifestExist: true,
      },
      {
        batchKey,
        sequence: 1,
        recordCount: 1,
        prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
        batchHash,
        manifestHash: sha256Hex(manifest),
        recordsKey: "records",
        manifestKey: "manifest",
        recordsBody,
        manifestBody: manifest,
        recordsExist: true,
        manifestExist: true,
      },
    ],
  });
  assert.equal(duplicated.some((issue) => issue.code === "duplicate_batch"), true);
  assert.equal(duplicated.some((issue) => issue.code === "duplicate_sequence"), true);

  const altered = verifyArchiveChain({
    source: "security_events",
    batches: [
      {
        batchKey,
        sequence: 1,
        recordCount: 1,
        prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
        batchHash,
        manifestHash: sha256Hex(manifest),
        recordsKey: "records",
        manifestKey: "manifest",
        recordsBody: canonicalJson([{ ...record, eventType: "tampered" }]),
        manifestBody: manifest,
        recordsExist: true,
        manifestExist: true,
      },
    ],
  });
  assert.equal(altered.some((issue) => issue.code === "batch_hash_mismatch"), true);

  const malformed = verifyArchiveChain({
    source: "security_events",
    batches: [
      {
        batchKey,
        sequence: 1,
        recordCount: 1,
        prevHash: AUDIT_ARCHIVE_GENESIS_HASH,
        batchHash,
        manifestHash: sha256Hex(manifest),
        recordsKey: "records",
        manifestKey: "manifest",
        recordsBody: '{"tampered":true}',
        manifestBody: manifest,
        recordsExist: true,
        manifestExist: true,
      },
    ],
  });
  assert.equal(malformed.some((issue) => issue.code === "altered_object"), true);
});

test("archive config refuses the media bucket and incomplete credentials", () => {
  assert.equal(
    readAuditArchiveConfig({
      AWS_S3_BUCKET: "emmu-media",
      AWS_REGION: "ap-south-1",
      AUDIT_ARCHIVE_S3_BUCKET: "emmu-media",
      AUDIT_ARCHIVE_AWS_ACCESS_KEY_ID: "AKIATEST",
      AUDIT_ARCHIVE_AWS_SECRET_ACCESS_KEY: "secret",
    }),
    null
  );
  assert.equal(
    readAuditArchiveConfig({
      AWS_S3_BUCKET: "emmu-media",
      AWS_REGION: "ap-south-1",
      AUDIT_ARCHIVE_S3_BUCKET: "faithsouls-audit-archive",
    }),
    null
  );
});
