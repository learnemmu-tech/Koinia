# Advanced security controls

Phase 7 adds server-verified step-up authentication, dual control for sensitive receiving-method changes, privilege-change auditing, anomaly detection, and incident response. It reuses `security_events`, `database_audit_log`, the notification outbox, dashboards, Clerk sessions, and PostgreSQL.

Code in this repository is implemented locally. Clerk Dashboard MFA, Production migrations, and live payment or AWS changes are administrator actions and were not performed.

## Inspection findings

- Clerk sessions proved sign-in. Sensitive church receiving, QR, and membership-role mutations did not check recent factor verification.
- The application did not read Clerk `factorVerificationAge` or session claim `fva`. Client MFA flags were unused and remain unused.
- Bank, UPI, and QR changes executed immediately after Church Admin authorization. There was no second-administrator approval.
- Membership role changes were authorized but not recorded as security events.
- Repeated failures were stored as individual events. There was no grouped anomaly detector.
- Dashboards could acknowledge events. There was no incident record with status, investigator, notes, and linked evidence.

Clerk `strict_mfa` can silently downgrade to first-factor reverification when the user has no second factor. FaithSouls therefore reads `factorVerificationAge` / `fva` on the server and does not treat Clerk's downgrade as MFA.

## MFA and step-up enforcement status

Implemented locally:

- Server actions and APIs read Clerk session assurance. They ignore any client `mfaVerified` field.
- Church and organization sensitive actions require first-factor verification within 10 minutes. If the session already shows a second factor, that second factor must also be within 10 minutes.
- Super Admin sensitive actions require a verified second factor within 10 minutes. If `fva[1]` is `-1`, the action fails closed.
- Missing, invalid, or expired assurance fails closed.
- Successful and failed step-up attempts are recorded as `authentication.step_up.succeeded` and `authentication.step_up.failed`. Metadata stores ages and the operation name. OTPs, recovery codes, secrets, and tokens are not stored.
- Dashboard clients wrap sensitive server actions in Clerk `useReverification()`. Frontend prompts alone are not treated as enforcement.

Not claimed:

- MFA is not fully enforced for every administrator until Clerk MFA is enabled and Super Admins enroll a second factor.
- A user without an enrolled second factor can still complete church-admin step-up with a recent first factor. That is step-up, not MFA.

## Clerk administrator actions

These were not performed by this change:

1. Enable MFA in the Clerk Dashboard, including authenticator app and backup codes.
2. Require MFA for Super Admin users.
3. Confirm session tokens include the default `fva` claim.
4. Optionally add `{{session.reverification_id}}` if later per-action correlation is required.
5. Keep the reverification window at or below 10 minutes if it is customized.

Until MFA is enabled and Super Admins enroll a second factor, Super Admin sensitive actions fail closed.

## Sensitive operation policy

Step-up is required for:

- Church receiving authorization
- Bank, UPI ID, and QR changes or removal
- Campaign receiving-method selection
- Church membership role changes and membership removal
- Super Admin organization suspend and restore
- Super Admin incident create, status, assignment, and notes
- Second-administrator approval or rejection of a pending receiving change

Routine donation verification, offline recording, and thank-you message edits do not require the new approval workflow.

## Approval workflow

Bank, UPI ID, QR upload, and QR removal from the dashboard create a `financial_change_requests` row when a second eligible administrator exists.

Eligible approvers are active church admins of that church and active organization owners or org admins. The requester cannot approve their own change. Permissions are rechecked at approval and execution. Requests expire after 24 hours. A church can have only one pending request. Approval claims the row before execution so a second approval cannot apply the change twice. Current donor receiving details stay unchanged until execution. Rejected, expired, or cancelled requests leave the live receiving methods as they were.

If no second eligible administrator exists, the change executes after step-up and is recorded as `donation.receiving.single_admin_exception` with high severity.

Receiving-method create, single-admin execution, and approval lock the church row with `SELECT id FROM churches WHERE id = $churchId FOR UPDATE` inside the same database transaction. Concurrent receiving changes for one church therefore run one after another. Two simultaneous single-admin changes both execute in sequence and leave one consistent live method. Two simultaneous dual-admin requests cannot both become pending, and neither applies live donor details before a second administrator approves.

Payloads are encrypted with the existing donation field key. Confirmation text uses masked UPI IDs or account last four digits. Direct church bank/UPI donation behavior is unchanged.

## Super Admin church-scoped video and content authorization

Super Admin identity comes from `users.platform_role = super_admin`. `userCanManageChurch` returns true for a Super Admin on any existing church. Church-scoped video and content operations use that church-manager check:

- `/api/videos` organization-scope create, and `createChurchVideo` / `updateChurchVideo` / `deleteChurchVideo` for `organization` videos, authorize with `userCanManageChurch`.
- `/api/content` organization-scope create, update, and delete authorize with `userCanManageChurch` through `userCanManageContentRecord`.

Those church-scoped Super Admin operations do not call `assertPlatformSuperAdminApiMutation` and therefore do not require Super Admin second-factor verification. They still require a verified request identity. A Super Admin who is not a church member can manage that church’s videos and content because of the platform role.

`platform_public` video and content mutations remain Super Admin sensitive actions. They require Super Admin identity and a verified second factor within 10 minutes on the same request. Church-scoped authorization is unchanged by this documentation.

## Privilege protection

Role and tenant identifiers from the client cannot elevate access. Authorization still comes from PostgreSQL membership and `users.platform_role`.

Recorded events include church role changes, membership approval or rejection, membership removal, denied privilege attempts, and organization suspend or restore. Cross-tenant membership IDs remain forbidden.

## Anomaly detection rules and thresholds

`/api/cron/security-anomalies` runs every 10 minutes with the existing `CRON_SECRET` bearer check. Detection uses PostgreSQL `security_events`. A single failure never creates an anomaly. Repeated detections for the same rule and group are suppressed for the rule window.

| Rule | Window | Threshold | Group | Severity |
| --- | --- | --- | --- | --- |
| Failed step-up | 15 min | 5 | actor | high |
| Denied cross-tenant or privilege attempts | 15 min | 5 | actor | high |
| Receiving-method or QR changes | 30 min | 4 | church | high |
| Sensitive financial change burst | 30 min | 3 | church | high |
| Razorpay verification failures | 15 min | 5 | organization | high |
| Webhook signature failures | 15 min | 5 | global | critical |
| Notification dead letters | 60 min | 5 | global | high |
| Archive export or integrity failures | 60 min | 3 | global | critical |
| Reconciliation mismatches | 60 min | 3 | organization | critical |
| Repeated privileged financial changes | 30 min | 3 | actor | high |

Optional overrides use `ANOMALY_<RULE_ID>_THRESHOLD` and `ANOMALY_<RULE_ID>_WINDOW_MINUTES`. Thresholds below 2 and windows below 5 minutes are ignored.

Detected anomalies are stored as `security.anomaly.detected`. Critical cases already notify Super Admins through the existing outbox. The detector does not suspend users or block donations.

False-positive risks: a busy church can change receiving details several times during onboarding; a payment provider outage can raise verification or webhook failures; archive misconfiguration can raise repeated integrity events. Review the linked correlation IDs before taking any containment action.

## Incident response workflow

Super Admins can open incidents at `/super-admin/security/incidents`.

Each incident stores classification, severity, status (`open`, `investigating`, `contained`, `closed`), optional investigator, linked security events, notes, and a timeline. Evidence guidance tells operators to preserve `security_events`, `database_audit_log`, and archive batches. Containment guidance points to existing authorized workflows. The incident screens do not modify donation records, cancel subscriptions, or suspend users.

Church Admins cannot list or read incidents.

## Operational recovery

1. If step-up fails, the administrator should complete Clerk reverification or enroll MFA, then retry.
2. If a receiving change is pending, a second administrator should approve or reject it. Abandoned requests expire and leave live details unchanged.
3. If a single-admin exception was recorded, review the church's administrator roster and add a second approver when possible.
4. If an anomaly fires, open an incident, attach the related events, and use existing suspend, receiving-method, or credential-rotation workflows only after review.
5. Apply `drizzle/0046_advanced_security_controls.sql` to each environment through the normal migration process. This Phase 7 work applied it only to local `ebenezer_test`.

## Remaining limitations

- MFA enrollment and Clerk Dashboard settings are administrator actions.
- Session `fva` proves recent factor verification. It does not bind that verification to one specific action unless `reverification_id` is later added.
- Core donation mutation functions remain callable by existing internal tests. The user-facing server actions and APIs are the step-up and approval boundary.
- Anomaly detection is heuristic. It can miss slow attacks and can flag legitimate bursts.
- Incident containment is manual.
- Production, Clerk, AWS, and live Razorpay systems were not modified.
