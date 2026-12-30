# Security notification outbox

Phase 4 delivers selected Phase 2 and Phase 3 security events through the existing in-app notification table and the existing Resend email service. It does not add a second notification product, dashboard, or inbox UI.

## Event-to-recipient policy

`src/lib/security/notification-policy.ts` is the only routing table. Events that are not listed are stored as security events and are not notified.

### Church Admin

Active `church_admin` members of the affected church receive:

- donation submitted, verified, rejected, amount corrected, or recorded offline
- bank/UPI receiving method created, changed, or removed
- QR uploaded, replaced, or removed
- receiving-change approval requests, decisions, and single-admin exceptions
- church role changes and membership removal
- receiving authorization granted or revoked
- payment method enabled or disabled
- suspicious or denied donation/receiving activity for that church

Church Admins may also receive basic subscription status notices when activation, renewal, payment failure, or entitlement suspension/restoration demonstrably affects their church. Those notices do not include amounts, receipts, provider IDs, or billing-management actions.

Church Admin subscription routing:

- Subscriptions belong to an organization, not to an individual church.
- If the security event includes a `churchId`, only active Church Admins of that church are notified, and only when the church belongs to the event organization.
- If the event has no `churchId`, Church Admins are notified only when the organization has exactly one church. That single church is treated as the affected church, and the outbox row stores that church ID.
- If the organization has more than one church and the event has no `churchId`, Church Admin notices are skipped. Owner/Org Admin and Super Admin routing continues.
- Church Admins of other churches or other organizations are never notified.

### Organization Owner / Org Admin

Billing notices go only to users who currently exist and have an **active** `organization_memberships` row for that organization with role `owner` or `org_admin`. This matches `requireBillingAdmin()` and `userCanManageOrganization()`. `organizations.owner_id` is a workspace pointer, not an authorization bypass. A stale, missing, invited, or suspended owner membership does not receive billing notices.

- checkout created, failed, or unknown outcome
- activation, renewal, payment failure, and entitlement changes
- refund and dispute events
- reconciliation mismatches and selected billing anomalies

### Super Admin

Platform Super Admins receive high and critical events such as cross-tenant denials, invalid webhook signatures, webhook processing failures, disputes, chargebacks, entitlement suspension, and reconciliation mismatches. A failed signup-IP persist is recorded as high-severity `authentication.signup` and is enqueued for Super Admins. Routine events are not sent to Super Admins. Outbox dead-letter events are recorded for audit and excluded from notification delivery so a failed notice cannot enqueue another notice.

### Intentionally excluded

Routine or noisy events are excluded, including checkout initiation, verification start, webhook processing start/success/duplicate, campaign publish noise, checkout abandon, and all `audit.notification.*` / `security.notification.*` delivery events. Delivery failures never enqueue another notification.

## Recipients and tenant isolation

Recipients are resolved on the server from current database membership and `users.platform_role`. Client-supplied user IDs, roles, church IDs, and organization IDs are ignored.

Delivery revalidates authorization. Removed, suspended, invited, or inactive members are not sent the notice. Billing delivery requires a current active owner or org-admin membership. Church Admin delivery requires an active `church_admin` membership for the outbox church ID. A Church Admin never receives another church's donation events. Church Admins are not granted billing-management permission by these notices.

## Outbox schema and lifecycle

Migration `drizzle/0043_security_notification_outbox.sql` adds `security_notification_outbox` and the in-app notification type `security`.

Each row stores:

- originating `security_event_id`
- recipient user, channel (`in_app` or `email`), audience, tenant scope
- status: `pending`, `processing`, `delivered`, `retryable_failure`, `dead_letter`
- attempt count, max attempts, next retry time, claim timestamp, last error
- provider message ID or in-app notification ID after confirmed delivery

Idempotency is the unique key `(security_event_id, recipient_user_id, channel)`. Reprocessing an event does not create a second notification.

## Worker scheduling and authentication

`GET /api/cron/security-notifications` uses the existing `CRON_SECRET` Bearer convention. Unauthenticated requests return 401.

`vercel.json` schedules the worker every five minutes. Each invocation claims a bounded batch with `FOR UPDATE SKIP LOCKED`. Concurrent workers cannot deliver the same row at the same time.

In-app delivery inserts into `notifications` and is marked delivered only after the insert succeeds. Email delivery uses `sendEmail()` and is marked delivered only after Resend accepts the message. The two channels retry independently.

## Retry, crash recovery, and dead letter

Transient failures use exponential backoff starting at 30 seconds and capped at one hour. After 8 attempts the row becomes `dead_letter`. A processing claim older than 5 minutes is treated as a crashed worker and can be reclaimed. Email retries reuse `security-outbox:{outboxId}` as the Resend idempotency key. In-app retries look up an existing notification whose `content_id` is the outbox ID.

Dead-letter recording writes `audit.notification.dead_letter`. That event type is excluded from notification policy, so it cannot create a recursive outbox loop. Dead-letter rows are never claimed automatically.

## Sensitive data

Notification content uses event titles, tenant names the recipient is allowed to see, timestamps, and an application-relative next action. It does not include bank account numbers, UPI IDs, secrets, tokens, ciphertext, raw webhook payloads, donor identity, or stack traces. Outbox `last_error` is truncated and email addresses are redacted.

## Operational monitoring and manual recovery

Each worker run logs claimed, delivered, retried, dead-lettered, pending, retrying, dead-letter count, oldest dead-letter timestamp, and oldest dead-letter age in seconds.

An authorized operator can inspect the same non-sensitive summary from `GET /api/cron/security-notifications` with `Authorization: Bearer $CRON_SECRET`. The response includes a bounded `deadLetterItems` list with outbox ID, event type, channel, audience, tenant IDs, attempt count, sanitized last error, and timestamps. It does not include recipient email, bank details, tokens, or raw provider payloads.

To investigate a dead-letter item:

```sql
SELECT id, security_event_id, channel, event_type, audience,
       organization_id, church_id, attempt_count, last_error,
       created_at, updated_at
FROM security_notification_outbox
WHERE status = 'dead_letter'
ORDER BY updated_at ASC;
```

If `last_error` is `recipient_unauthorized`, do not retry until the recipient again has the required active membership. If the fault was transient and is now fixed, retry one item:

```sql
UPDATE security_notification_outbox
SET status = 'pending',
    next_attempt_at = now(),
    claimed_at = null,
    claimed_by = null
WHERE id = '<outbox-id>'
  AND status = 'dead_letter';
```

To resolve an item that should not be delivered, leave it in `dead_letter` or delete that outbox row after recording the operational decision. Do not reset every dead-letter row, and do not lower `max_attempts` to force automatic retries.

Do not apply `0043_security_notification_outbox.sql` to Production until that migration is explicitly approved.
