import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  skipValidation: process.env.SKIP_ENV_VALIDATION === "true",

  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),

    DATABASE_URL: z.string().min(1),

    CLERK_SECRET_KEY: z.string().min(1),

    UMAMI_WEBSITE_ID: z.string().optional(),
    SUPER_ADMIN_EMAIL: z.string().email().optional(),
    ADMIN_NOTIFICATION_EMAIL: z.string().email().optional(),
    CONTACT_EMAIL: z.string().email().optional(),

    RAZORPAY_KEY: z.string().optional(),
    RAZORPAY_SECRET_KEY: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    RAZORPAY_STARTER_PLAN_ID: z.string().optional(),
    RAZORPAY_PROFESSIONAL_PLAN_ID: z.string().optional(),
    RAZORPAY_STARTER_PLAN_ID_PROMO: z.string().optional(),
    RAZORPAY_PROFESSIONAL_PLAN_ID_PROMO: z.string().optional(),
    RAZORPAY_STARTER_MONTHLY_PLAN_ID: z.string().optional(),
    RAZORPAY_PRO_MONTHLY_PLAN_ID: z.string().optional(),
    RAZORPAY_STARTER_YEARLY_PLAN_ID: z.string().optional(),
    RAZORPAY_PRO_YEARLY_PLAN_ID: z.string().optional(),
    RAZORPAY_STARTER_MONTHLY_OFFER_PLAN_ID: z.string().optional(),
    RAZORPAY_PRO_MONTHLY_OFFER_PLAN_ID: z.string().optional(),
    RAZORPAY_STARTER_YEARLY_OFFER_PLAN_ID: z.string().optional(),
    RAZORPAY_PRO_YEARLY_OFFER_PLAN_ID: z.string().optional(),
    RAZORPAY_SUBSCRIPTION_TOTAL_COUNT: z.string().optional(),
    PAYMENT_PROVIDER: z.enum(["razorpay", "stripe"]).optional(),

    /** Required in production / Vercel. Rate limiting fails closed without these. */
    UPSTASH_REDIS_REST_URL: z.string().url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
    CRON_SECRET: z.string().min(1).optional(),

    /** Optional. When unset, sends fail instead of being reported as delivered. */
    RESEND_API_KEY: z.string().min(1).optional(),
    RESEND_FROM_EMAIL: z.string().min(1).optional(),
    RESEND_REPLY_TO: z.string().min(1).optional(),
    RESEND_WEBHOOK_SECRET: z.string().min(1).optional(),
    RESEND_FROM_BILLING: z.string().min(1).optional(),
    RESEND_FROM_SECURITY: z.string().min(1).optional(),
    RESEND_FROM_SUPPORT: z.string().min(1).optional(),
    RESEND_FROM_CONTACT: z.string().min(1).optional(),
    RESEND_FROM_PRIVACY: z.string().min(1).optional(),
    RESEND_FROM_ADMIN: z.string().min(1).optional(),
    EMAIL_SENDING_DOMAIN: z.string().min(1).optional(),
    EMAIL_BRAND_NAME: z.string().min(1).optional(),

    /** Server-only Vercel API token for customer custom domains. */
    VERCEL_TOKEN: z.string().min(1).optional(),
    VERCEL_PROJECT_ID: z.string().min(1).optional(),
    VERCEL_TEAM_ID: z.string().min(1).optional(),

    AWS_REGION: z.string().min(1),
    AWS_S3_BUCKET: z.string().min(1),
    AWS_ACCESS_KEY_ID: z.string().min(1),
    AWS_SECRET_ACCESS_KEY: z.string().min(1),

    /** Dedicated audit archive. Never reuse the media bucket. Optional until an administrator configures it. */
    AUDIT_ARCHIVE_S3_BUCKET: z.string().min(1).optional(),
    AUDIT_ARCHIVE_AWS_REGION: z.string().min(1).optional(),
    AUDIT_ARCHIVE_AWS_ACCESS_KEY_ID: z.string().min(1).optional(),
    AUDIT_ARCHIVE_AWS_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    AUDIT_ARCHIVE_OBJECT_LOCK_MODE: z.enum(["GOVERNANCE", "COMPLIANCE"]).optional(),
    AUDIT_ARCHIVE_OBJECT_LOCK_DAYS: z.string().optional(),

    /** Server-only scrypt passphrase for AES-256-GCM donation account numbers. At least 16 characters. */
    DONATION_FIELD_KEY: z.string().min(16).optional(),

    /** Shepherd AI — server-only. Never expose via NEXT_PUBLIC_. */
    GEMINI_API_KEY: z.string().min(1).optional(),
    GEMINI_MODEL: z.string().min(1).optional(),
    /** Legacy / unused by Shepherd (kept optional for local leftovers). */
    OPENAI_API_KEY: z.string().min(1).optional(),
    OPENAI_MODEL: z.string().min(1).optional(),
  },

  client: {
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
    NEXT_PUBLIC_CLERK_SIGN_IN_URL: z.string().optional(),
    NEXT_PUBLIC_CLERK_SIGN_UP_URL: z.string().optional(),
    /** Public origin for payment returns, invites, and emails. Required in production. */
    NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  },

  experimental__runtimeEnv: {
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    NEXT_PUBLIC_CLERK_SIGN_IN_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL,
    NEXT_PUBLIC_CLERK_SIGN_UP_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_UP_URL,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },

  emptyStringAsUndefined: true,
});
