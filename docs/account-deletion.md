# Account deletion and signup IP

Automated account erasure is not implemented. Settings provide sign-out. A signed-in user can submit a deletion request through `/legal/privacy-rights`. The request is stored in `privacy_requests` with status `submitted`. Fulfillment is manual.

Signup IP lives on the account row:

- `users.signup_ip`
- `users.signup_ip_captured_at`

The same address is copied onto the `authentication.signup` security event as `security_events.ip_address`. Later connection audits store IP in `audit_logs.metadata.ipAddress` for `action = 'client.connection'`. Those connection rows are purged after 90 days. Signup IP is kept for the life of the account.

Deleting the `users` row removes `signup_ip` because the columns are on that row. A naive `DELETE FROM users` fails while restrict foreign keys still point at the user. `security_events.actor_user_id` and `audit_logs.actor_user_id` are `ON DELETE SET NULL`, so those rows can remain after the user is gone unless the operator also clears the stored addresses.

## Manual deletion procedure

Perform these steps on the application database after confirming the deletion request. Do not run them against Production from this repository’s local test workflow.

1. Identify the account.

```sql
select id, email, clerk_id, signup_ip, signup_ip_captured_at
from users
where id = '<user-id>';
```

2. Confirm the privacy request.

```sql
select id, request_type, status, details
from privacy_requests
where user_id = '<user-id>'
order by created_at desc;
```

3. Keep records that still have a legal, accounting, or security reason, including verified donations, payment receipts, and legal acceptances, unless a separate retention decision says otherwise.

4. Clear signup IP from the live account if the user row will be retained for a time:

```sql
update users
set signup_ip = null,
    signup_ip_captured_at = null
where id = '<user-id>';
```

5. If the deletion decision includes erasing the signup address from security events, clear it there as well. The event row itself can remain as a security record with a null address:

```sql
update security_events
set ip_address = null
where actor_user_id = '<user-id>'
  and event_type = 'authentication.signup';
```

6. If the deletion decision includes immediate removal of connection-audit addresses, delete those rows. Otherwise they expire after 90 days:

```sql
delete from audit_logs
where actor_user_id = '<user-id>'
  and action = 'client.connection';
```

7. Before deleting the `users` row, clear or reassign every restrict reference:

- `organizations.owner_id`
- `financial_change_requests.requested_by_user_id`
- `security_incidents.created_by_user_id`
- `security_incident_notes.author_user_id`
- `legal_acceptances.user_id`
- `privacy_requests.user_id`
- `donation_requests.member_id`
- `invitations.invited_by`
- `church_group_invitations.invited_by`

8. Delete the application user. This removes `users.signup_ip` with the row:

```sql
delete from users
where id = '<user-id>';
```

9. Delete the Clerk user for the stored `clerk_id`.

10. Mark the privacy request completed and record the operator note in `privacy_request_events`.

This procedure is manual. The product does not currently erase every related security record, backup, or provider copy on the same day.
