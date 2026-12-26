ALTER TABLE "donations" ADD COLUMN IF NOT EXISTS "intended_amount" numeric(12, 2);

UPDATE "donations"
SET "intended_amount" = "amount"
WHERE "intended_amount" IS NULL;
