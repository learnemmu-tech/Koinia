-- Read-only pre-migration report for donation payment references.
-- Canonical rule, identical to normalizePaymentReference() and migration 0041:
--   remove every JavaScript \s whitespace character, then uppercase ASCII a-z only.
-- The unique index includes every row with:
--   church_id IS NOT NULL
--   payment_reference IS NOT NULL
--   verification_status IN ('awaiting_verification', 'verified')
-- Empty strings and whitespace-only references are included. A non-null value
-- that normalizes to '' is in the index and must be reviewed.
-- Run this before applying 0041. The function from 0041 is not required.
-- Do not delete, rewrite, or automatically reject rows from this script.
--
-- If any row is returned, 0041 must not be applied until a church administrator
-- manually resolves each finding:
--   1. Keep the donation that matches the bank or UPI receipt.
--   2. Reject the other awaiting_verification rows with a recorded reason.
--   3. Leave verified historical gifts unchanged unless the church confirms
--      they are the same transfer. Never auto-credit or auto-delete.
--   4. Re-run this query until it returns no rows.
-- Different churches may share a reference. That is allowed.
--
-- report_kind:
--   duplicate         two or more active rows in one church share a canonical reference
--   empty_canonical   one or more active rows in one church have a non-null
--                     payment_reference that normalizes to an empty string

WITH scoped AS (
  SELECT
    church_id,
    id,
    payment_reference,
    verification_status,
    created_at,
    translate(
      regexp_replace(
        payment_reference,
        '['
          || chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(32)
          || chr(160) || chr(5760)
          || chr(8192) || chr(8193) || chr(8194) || chr(8195)
          || chr(8196) || chr(8197) || chr(8198) || chr(8199)
          || chr(8200) || chr(8201) || chr(8202)
          || chr(8232) || chr(8233) || chr(8239)
          || chr(8287) || chr(12288) || chr(65279)
        || ']+',
        '',
        'g'
      ),
      'abcdefghijklmnopqrstuvwxyz',
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    ) AS canonical_reference
  FROM donations
  WHERE church_id IS NOT NULL
    AND payment_reference IS NOT NULL
    AND verification_status IN ('awaiting_verification', 'verified')
)
SELECT
  'duplicate'::text AS report_kind,
  church_id,
  canonical_reference,
  count(*) AS row_count,
  array_agg(id ORDER BY created_at) AS donation_ids,
  array_agg(verification_status ORDER BY created_at) AS verification_statuses,
  array_agg(payment_reference ORDER BY created_at) AS payment_references
FROM scoped
GROUP BY church_id, canonical_reference
HAVING count(*) > 1

UNION ALL

SELECT
  'empty_canonical'::text AS report_kind,
  church_id,
  canonical_reference,
  count(*) AS row_count,
  array_agg(id ORDER BY created_at) AS donation_ids,
  array_agg(verification_status ORDER BY created_at) AS verification_statuses,
  array_agg(payment_reference ORDER BY created_at) AS payment_references
FROM scoped
WHERE canonical_reference = ''
GROUP BY church_id, canonical_reference

ORDER BY report_kind, church_id, canonical_reference;
