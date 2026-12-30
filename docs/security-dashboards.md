# Security dashboards

Phase 5 adds read-and-review views on top of `security_events` and the Phase 4 outbox. It does not create another audit store and does not add payment, donation, or billing mutations.

## Routes

- Super Admin Security Center: `/super-admin/security`
- Super Admin incidents: `/super-admin/security/incidents`
- Church Admin Security Activity: `/dashboard/security`
- Owner / Org Admin Subscription Activity: `/dashboard/billing/security`

## Access rules

Identity comes from the Clerk session. Role and tenant membership come from PostgreSQL.

- Super Admin: `users.platform_role = super_admin`
- Church Admin: active `church_admin` membership for the church
- Owner / Org Admin: active organization membership with role `owner` or `org_admin`

`organizations.owner_id` alone does not grant access. Client-supplied user, role, church, or organization IDs are ignored except as Super Admin filters after validation.

## Tenant isolation

Church Admins see only events for churches they actively administer. Donation and receiving events must match that church ID. Basic subscription status events appear only when the event church ID matches, or when the organization has exactly one church.

Owners and Org Admins see organization subscription, payment, refund, and dispute events for their organization. They do not receive a church donation security inbox from this view.

Cross-tenant event IDs return no event.

## Acknowledgement

`security_event_reviews` stores reviewer, audience, tenant snapshot, status, and timestamp. The original `security_events` row is not updated or deleted. Acknowledgement is not resolution and does not prove that an incident is safe.

A Super Admin acknowledgement does not change Church Admin or Org Admin access.

## Sensitive data

Dashboard metadata is redacted again on read. Church Admin subscription details omit amounts, receipts, plan IDs, and Razorpay identifiers. Donor identity fields are omitted from Church Admin views. Dead-letter operational counts are shown only in the Super Admin Security Center.

## Operations

Do not apply `0044_security_event_reviews.sql` to Production until that migration is explicitly approved.
