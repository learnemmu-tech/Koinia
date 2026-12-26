CREATE UNIQUE INDEX IF NOT EXISTS "subscriptions_razorpay_subscription_id_unique"
ON "subscriptions" ("razorpay_subscription_id")
WHERE "razorpay_subscription_id" IS NOT NULL;
