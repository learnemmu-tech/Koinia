# Security event recording

Phase 1 adds a central, tenant-aware security event service. Phase 2 records church-direct donation and receiving-detail events through `src/lib/security/donation-events.ts`. Phase 3 records FaithSouls SaaS subscription and Razorpay payment events through `src/lib/security/subscription-events.ts`. Church donations remain direct bank/UPI transfers.

## Why `security_events` is a separate table

`audit_logs` already stores `client.connection` rows and donation verification side writes. The trial cron deletes `client.connection` rows older than 90 days. Security events need category, severity, outcome, actor attribution, correlation IDs, redacted metadata, and append-only application behavior. Mixing those requirements into `audit_logs` would risk connection cleanup deleting financial evidence and would force a rewrite of existing donation audit writes.

Existing `audit_logs` and `donation_verification_events` rows stay unchanged.

## Architecture

- `src/lib/security/event-types.ts` validates categories, severities, outcomes, and identifiers.
- `src/lib/security/mask.ts` redacts metadata on the server before persistence.
- `src/lib/security/request-context.ts` builds correlation IDs, IP, user agent, and Clerk session identity.
- `src/lib/security/record-event.ts` validates tenant scope, derives the actor, and inserts one row.

There is no public audit API. Phase 4 adds a durable notification outbox; see `docs/security-notifications.md`. Phase 5 adds role-specific dashboards; see `docs/security-dashboards.md`. Phase 6 adds database triggers and an external archive; see `docs/security-audit-archive.md`. Phase 7 adds step-up, financial approvals, anomaly detection, and incidents; see `docs/security-advanced-controls.md`. Account deletion and signup-IP erasure are manual; see `docs/account-deletion.md`.

## Event schema

Each `security_events` row stores:

- `id`
- `event_type`
- `category`
- `severity`
- `outcome`
- `actor_kind`, `actor_user_id`, `actor_role`, `system_actor`
- `organization_id`, `church_id`
- `entity_type`, `entity_id`
- `correlation_id`
- `ip_address`, `user_agent`
- `metadata` (redacted JSON)
- `before_hash`, `after_hash`
- webhook provider, event ID, and signature result
- `created_at`

Organization and church IDs are snapshotted at insert time. They are not foreign keys, so later tenant deletion cannot erase the recorded scope.

## Categories

`donation`, `receiving_details`, `subscription`, `payment`, `refund`, `dispute`, `authentication`, `authorization`, `admin`, `storage`, `webhook`, `database`, `audit`, `infrastructure`

Unknown categories are rejected.

## Severity

- `routine`: expected operational activity
- `important`: successful sensitive change
- `high`: denied access, failed verification, or suspicious activity
- `critical`: financial integrity or credential risk

Unknown severity values are rejected.

## Outcomes

`success`, `denied`, `failed`, `detected`

A denied or failed attempt must use `denied` or `failed`. It must not be recorded as `success`.

## Actor attribution

Authenticated application actions use `{ source: "session" }`. The service reads the Clerk session on the server and loads the application user. Client-supplied user IDs, roles, and `context.clerkId` are ignored.

Background jobs and webhooks use `{ source: "system", systemActor }`:

- `system.cron`
- `system.job`
- `webhook.razorpay`
- `webhook.stripe`
- `webhook.resend`
- `webhook.clerk`

Unauthenticated attempts use `{ source: "anonymous" }`.

Actor role is derived from `users.platform_role` and active organization or church membership. Super Admin is recorded as `super_admin`.

## Tenant attribution

If `churchId` is present, the church must exist. If `organizationId` is also present, it must match the church. If only `organizationId` is present, the organization must exist. Invalid tenant associations are rejected.

## Request context and trusted proxy headers

`securityContextFromRequest()` records:

- Clerk user ID from `auth()`
- correlation ID from `x-request-id`, then `x-vercel-id`, then `x-correlation-id`, otherwise a generated UUID
- IP from `x-vercel-forwarded-for`, then `x-real-ip`, then the first hop of `x-forwarded-for`
- user agent, truncated to 512 characters
- timestamp

This matches the existing Vercel/Next.js connection-audit convention. Body fields are not used as IP or actor identity.

Webhook events may store provider, Razorpay event ID, correlation ID, and signature validation outcome. Raw webhook secrets and full payloads are not stored.

Cron events use a system actor.

## Metadata redaction

Redaction runs on the server before insert.

Never persist:

- full bank account numbers (last four digits only)
- Razorpay keys or secrets
- webhook secrets
- Clerk secrets or session tokens
- AWS credentials
- passwords or authentication tokens
- raw encrypted bank-account ciphertext
- complete sensitive webhook payloads

QR metadata may include object ID, content hash, file type, file size, and a redacted UPI destination.

Nested objects are redacted recursively. Oversized, circular, or unexpected payloads are rejected.

## Transaction requirements

Pass the caller's Drizzle transaction as the first argument:

```ts
await db.transaction(async (tx) => {
  // business write
  await recordSecurityEvent(tx, {
    eventType: "donation.qr.replaced",
    category: "receiving_details",
    severity: "important",
    outcome: "success",
    actor: { source: "session" },
    churchId,
    entityType: "stored_object",
    entityId: storedObjectId,
    metadata: { objectId: storedObjectId, sha256, mimeType, sizeBytes },
    context: await securityContextFromRequest(request),
  });
});
```

If the transaction rolls back, the security event rolls back with it.

Rejected attempts should be recorded in a separate statement with `outcome: "denied"` so a rolled-back business transaction does not erase the denial.

`recordSecurityEvent()` throws if validation or insert fails. Critical financial operations in later phases must treat that failure as an operation failure.

`recordSecurityEventBestEffort()` logs the failure and returns `null`. Use it only when the business result must still be returned, and never to hide a missing mandatory financial audit.

Phase 3 observes the existing Razorpay subscription lifecycle. Audit recording does not change checkout ownership, unknown-create retry, live payment verification, paid-charge validation, refund/dispute entitlement holds, or webhook claim ordering.

## Retention

- `security_events`: retained indefinitely in Phase 1. Application code has no update or delete method.
- `audit_logs` `client.connection`: still deleted after 90 days by the trial cron.
- Other `audit_logs` actions and `donation_verification_events`: unchanged.

## Tamper resistance

Application paths only insert security events. There is no public read or write API.

This is not tamper-proof. The application database role and any privileged PostgreSQL user can still update or delete rows until a later phase adds independent export, such as object-lock storage or a hash chain.

If a dedicated insert-only database role is introduced later, a DBA should:

1. Create a role that can `INSERT` and `SELECT` on `security_events`.
2. Revoke `UPDATE` and `DELETE` on `security_events` from the application role.
3. Keep migration ownership on a separate role.

## Phase 2 donation events

Church-direct donation mutations record events through `recordDonationSecurityEvent()`. Successful sensitive writes share the business transaction. Denied attempts are recorded separately with `outcome: "denied"`.

Receiving events include bank, UPI, QR, declaration, authorization, and payment-method enable/disable. Donation events include submit, verify, reject, amount correction, offline recording, and duplicate references. Campaign events include create, update, publish, close/unpublish, method changes, and delete.

Anonymous public submissions use the anonymous actor. Authenticated members and administrators use the Clerk session, or the server-verified Clerk ID already obtained by the mutation. Super Admin actions are recorded with role `super_admin`.

## Phase 3 subscription events

Subscription checkout, verification, webhook, refund, dispute, entitlement, and reconciliation events are recorded through `recordSubscriptionSecurityEvent()`. Organization ID comes from server-side billing authorization or from a trusted local receipt/subscription association. Client-supplied actor, amount, Razorpay plan ID, and organization ownership are not trusted audit data.

Invalid Razorpay webhook signatures are recorded as anonymous/system denials without trusting payload organization or subscription IDs. Raw webhook bodies and webhook secrets are not stored.

Webhook retries reuse the existing `(provider, event_id)` claim. Processed and duplicate security events use the Razorpay event ID so a replay does not create a second activation record from monitoring.

Mandatory activation, refund, and dispute state changes currently commit through the existing Razorpay functions, which are not a single Drizzle transaction. Security events for those mutations are recorded immediately after the existing mutation succeeds. If audit recording fails, the payment lifecycle keeps its existing safe result and the failure is logged. Denied attempts are recorded separately.

Reconciliation monitoring inspects live Razorpay evidence and records mismatches. It does not overwrite a valid local subscription merely to clear an alert.

## Phase 4 notification outbox

Selected security events enqueue durable delivery work in `security_notification_outbox`. See `docs/security-notifications.md`. Delivery is asynchronous and never rolls back donation, subscription, refund, or entitlement mutations.

When `recordSecurityEvent()` is called with the root database handle, the event row and outbox rows are written in one transaction. When a caller already supplies a transaction, both writes share that transaction. Phase 3 subscription events that are recorded after a payment mutation remain best-effort: if that later recording fails, the payment result stays unchanged and no outbox row is created for the missing event.

## Future module usage

```ts
import { recordSecurityEvent } from "@/lib/security/record-event";
import {
  securityContextFromRequest,
  systemSecurityContext,
} from "@/lib/security/request-context";

await recordSecurityEvent(tx, {
  eventType: "authorization.church_admin.denied",
  category: "authorization",
  severity: "high",
  outcome: "denied",
  actor: { source: "session" },
  churchId,
  context: await securityContextFromRequest(request),
});

await recordSecurityEvent(db, {
  eventType: "webhook.razorpay.signature_invalid",
  category: "webhook",
  severity: "high",
  outcome: "detected",
  actor: { source: "system", systemActor: "webhook.razorpay" },
  webhook: {
    provider: "razorpay",
    eventId,
    signatureValid: false,
  },
  context: systemSecurityContext({ correlationId }),
});
```
