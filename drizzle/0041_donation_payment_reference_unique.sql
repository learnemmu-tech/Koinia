-- Church-scoped uniqueness for active payment references.
-- Canonical rule, identical to normalizePaymentReference():
--   remove every JavaScript \s whitespace character, then uppercase ASCII a-z only.
-- PostgreSQL upper() is not used, because it does not match JavaScript
-- toUpperCase() for characters such as ß.
-- Historical duplicates must be reviewed with
--   scripts/donation-payment-reference-duplicates.sql
-- before this index is applied. Do not rewrite or delete historical donations
-- from this migration. Do not run automatically against Production.
CREATE OR REPLACE FUNCTION normalize_donation_payment_reference(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT CASE
    WHEN value IS NULL THEN NULL
    ELSE translate(
      regexp_replace(
        value,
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
    )
  END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS "donations_church_payment_reference_unique"
ON "donations" ("church_id", normalize_donation_payment_reference("payment_reference"))
WHERE "church_id" IS NOT NULL
  AND "payment_reference" IS NOT NULL
  AND "verification_status" IN ('awaiting_verification', 'verified');
