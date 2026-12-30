# Database audit protection and external archive

Phase 6 strengthens `security_events` with database triggers, append-only controls, and an independently verifiable S3 archive. Production database and AWS changes are not applied by the application.

## Inspection findings

- Application audit writes go through `recordSecurityEvent()` into `security_events`. Metadata is redacted in `src/lib/security/mask.ts`. Snapshots are hashed with `hashSecuritySnapshot()`.
- There is no dedicated refund or dispute table. Those outcomes live on `subscriptions`, `billing_receipts`, and `security_events`.
- Local `ebenezer_test` currently connects as PostgreSQL superuser `postgres`, which also owns the application tables. Production roles were not discoverable from the repository and must not be assumed equivalent.
- Media storage uses `AWS_S3_BUCKET`. That bucket is not an audit archive. The repository contains no CloudTrail, Object Lock, or archive-bucket configuration.
- Cron jobs use `Authorization: Bearer $CRON_SECRET`.

The application database role, migration role, and AWS infrastructure role are different privilege domains.

## Architecture

1. PostgreSQL `AFTER` triggers write redacted before/after hashes into `database_audit_log` for critical financial tables.
2. `BEFORE UPDATE OR DELETE` triggers reject mutations of `security_events`, `database_audit_log`, and archive batch rows for non-superuser roles.
3. A scheduled exporter copies `security_events` and `database_audit_log` to a dedicated archive bucket in bounded, idempotent, hash-chained batches.
4. A scheduled verifier checks sequence, hashes, counts, duplicates, missing ranges, object existence, and chain consistency.
5. Critical integrity failures are recorded as `security_events` with severity `critical`, which the existing Phase 4 policy already routes to Super Admins.

Triggers do not protect against a PostgreSQL superuser or any role that can disable triggers or alter audit tables.

## Protected tables

INSERT, UPDATE, and DELETE are audited on:

- `church_donation_methods`
- `church_donation_profiles`
- `donations`
- `donation_campaigns`
- `donation_campaign_methods`
- `donation_verification_events`
- `stored_objects`
- `subscriptions`
- `billing_receipts`

`security_events` INSERT is audited. UPDATE and DELETE are blocked for non-superusers, except the foreign-key `actor_user_id` set-null that occurs when a user row is deleted.

Refund and dispute state is covered through `subscriptions`, `billing_receipts`, and `security_events`.

## Captured audit fields

Each `database_audit_log` row stores table name, operation, row key, tenant IDs when present, `current_user`, `session_user`, `application_name`, client address, transaction ID, timestamp, and redacted before/after JSON plus SHA-256 hashes.

The trigger does not read client-controlled session variables for actor identity. Row fields such as `recorded_by_user_id` remain row data, not proven session identity.

Sensitive values are replaced with `[redacted]`, including UPI IDs, account ciphertext, donor name/email/phone, payment references, and receipt customer identity. `account_number_last4` is retained.

## Transaction semantics

Trigger audit inserts run in the same transaction as the original row change. If the audit insert fails, the financial mutation rolls back. Application inserts continue to work because the triggers only add an audit row.

Rejected `UPDATE`/`DELETE` on audit tables abort the statement. The failed attempt cannot also persist a tamper event in the same aborted transaction. PostgreSQL logs the exception.

`database_audit_log` inserts are not themselves audited, which prevents recursive trigger writes. Triggers do not insert `security_events`.

## PostgreSQL roles and permissions

Recommended production roles:

- `faithsouls_app`: application DML. `SELECT`/`INSERT` on `security_events`. `SELECT` on `database_audit_log`. `SELECT`/`INSERT`/`UPDATE` of status fields on archive tables. No `UPDATE`/`DELETE`/`TRUNCATE` on audit evidence. No trigger or role administration.
- `faithsouls_migrator`: schema changes and trigger installation. Not used by the running application.
- `faithsouls_audit_admin`: break-glass maintenance. Superuser remains a bypass.

The migration revokes `UPDATE`, `DELETE`, and `TRUNCATE` on audit tables from `PUBLIC` and revokes direct `INSERT` on `database_audit_log` from `PUBLIC`. Table owners and superusers still retain inherent rights. Local `ebenezer_test` currently uses superuser `postgres`, so trigger enforcement is the practical control there.

Example administrator grants, after creating the roles:

```sql
GRANT SELECT, INSERT ON security_events TO faithsouls_app;
GRANT SELECT ON database_audit_log TO faithsouls_app;
GRANT SELECT, INSERT, UPDATE ON audit_archive_batches TO faithsouls_app;
GRANT SELECT, UPDATE ON audit_archive_cursors TO faithsouls_app;
REVOKE UPDATE, DELETE, TRUNCATE ON security_events FROM faithsouls_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON database_audit_log FROM faithsouls_app;
```

Do not run these against Production from this repository task.

## Migration order

1. Apply migrations through `0044_security_event_reviews`.
2. Apply `0045_database_audit_archive` with the migrator role.
3. Confirm triggers exist.
4. Grant the application role the privileges above.
5. Start the application and confirm donation and subscription writes still succeed.

Local test databases may apply `0045` with `drizzle-kit migrate` against `ebenezer_test` only.

## Archive export

Environment variables, all optional until an administrator configures the archive:

- `AUDIT_ARCHIVE_S3_BUCKET`
- `AUDIT_ARCHIVE_AWS_REGION`
- `AUDIT_ARCHIVE_AWS_ACCESS_KEY_ID`
- `AUDIT_ARCHIVE_AWS_SECRET_ACCESS_KEY`
- `AUDIT_ARCHIVE_OBJECT_LOCK_MODE`
- `AUDIT_ARCHIVE_OBJECT_LOCK_DAYS`

The exporter refuses to use `AWS_S3_BUCKET` or the media credentials. If archive configuration is missing, it records `audit.archive.not_configured` and does not skip records.

Export properties:

- Bounded batches of 100 records
- Deterministic batch keys
- Per-source sequences and SHA-256 hash chain
- Canonical JSON records and manifests
- Pending/failed batches retried before new ranges
- Cursor advanced only after a successful object write
- S3 put retries, then `audit.archive.export_failed`

Cron: `GET /api/cron/audit-archive` every 10 minutes.

## Archive verification

`GET /api/cron/audit-archive-verify` runs hourly at minute 15 and checks:

- sequence continuity
- duplicate batch IDs and sequences
- manifest hashes
- batch record counts
- missing objects
- hash-chain consistency
- unfinished pending or failed batches

Integrity failures are recorded as `audit.archive.integrity_failed` or `audit.archive.missing_batch` with severity `critical`.

## S3 archive bucket setup

Administrator actions, not performed by this application change:

1. Create a dedicated bucket, preferably in a separate AWS account, for example `faithsouls-audit-archive`.
2. Enable versioning.
3. Enable Object Lock when creating the bucket. Object Lock cannot be enabled later on an existing unlocked bucket.
4. Use default encryption, preferably SSE-KMS with a dedicated key.
5. Block public access.
6. Do not reuse the media bucket or media IAM user.

Example commands for an administrator workstation:

```bash
aws s3api create-bucket --bucket faithsouls-audit-archive --region ap-south-1 --object-lock-enabled-for-bucket --create-bucket-configuration LocationConstraint=ap-south-1
aws s3api put-bucket-versioning --bucket faithsouls-audit-archive --versioning-configuration Status=Enabled
aws s3api put-object-lock-configuration --bucket faithsouls-audit-archive --object-lock-configuration ObjectLockEnabled=Enabled,Rule={DefaultRetention={Mode=COMPLIANCE,Days=365}}
aws s3api put-public-access-block --bucket faithsouls-audit-archive --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-encryption --bucket faithsouls-audit-archive --server-side-encryption-configuration "{\"Rules\":[{\"ApplyServerSideEncryptionByDefault\":{\"SSEAlgorithm\":\"aws:kms\"}}]}"
```

Object Lock status in this project: requires administrator action. The application does not assume Object Lock is enabled.

## IAM least privilege

Archive writer role:

- `s3:PutObject` and `s3:GetObject` and `s3:HeadObject` on `arn:aws:s3:::faithsouls-audit-archive/audit/v1/*`
- `kms:Encrypt` and `kms:Decrypt` and `kms:GenerateDataKey` on the archive key if SSE-KMS is used
- no `s3:DeleteObject`, no `s3:PutBucketPolicy`, no `s3:PutObjectRetention` bypass, no media-bucket rights

Archive administrator role, separate from the writer:

- bucket policy, Object Lock, retention, and lifecycle administration
- no application runtime use

Do not weaken existing media-bucket permissions.

## CloudTrail

Administrator actions:

- Enable a multi-region trail with management events.
- Enable S3 data events for the audit archive bucket and the media bucket.
- Alert on `DeleteObject`, `DeleteBucket`, `PutBucketPolicy`, `PutObjectLockConfiguration`, `PutBucketVersioning`, `PutBucketPublicAccessBlock`, IAM policy changes, and console logins by archive administrators.

CloudTrail status in this project: requires administrator action. No CloudTrail configuration is present in the repository.

## Failure recovery

- Export failure: leave the batch `failed`, keep the cursor unchanged, fix credentials or bucket policy, then rerun `/api/cron/audit-archive`.
- Interrupted export after S3 write but before cursor update: rerun export. The same batch key and object keys are reused.
- Verification failure: treat as an incident. Compare local batch rows with archive objects. Do not rewrite historical `security_events` or `database_audit_log` rows.
- Missing archive configuration: configure the dedicated bucket and writer credentials. Do not point the exporter at the media bucket.

## Restoration and integrity verification

1. List local `audit_archive_batches` in sequence order.
2. Download each records object and manifest.
3. Recompute SHA-256 hashes and the hash chain with the same canonical JSON rules.
4. Confirm record counts and first/last IDs.
5. If an object is missing or altered, restore the locked object version if Object Lock and versioning were enabled. Do not invent replacement history.

## Known limitations

- A PostgreSQL superuser can disable triggers, update audit tables, or delete evidence.
- A table owner can often bypass `REVOKE` even when not superuser; triggers still block non-superuser mutations.
- Direct database access that never goes through audited tables is outside this control.
- Object Lock, CloudTrail, and a separate archive account are administrator responsibilities and were not verified here.
- Application-level `security_events` remain the business audit source; triggers add a second database-level trail.
