import "server-only";

type Bucket = { count: number; resetAt: number };

const memoryBuckets = new Map<string, Bucket>();

function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL)
  );
}

/** Deployed production must fail closed. `next start` on a workstation has no Upstash. */
function isDeployedProduction(): boolean {
  return Boolean(process.env.VERCEL);
}

let warnedLocalMemoryLimiter = false;

/**
 * Rate limiter.
 * Production / Vercel: Upstash Redis required (fail closed if missing/unavailable).
 * Local development: in-memory fallback for single-instance use.
 */
async function rateLimitByKey(
  key: string,
  prefix: string,
  limit: number,
  windowMs: number,
  onLimiterError: "closed" | "open" = "closed"
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const production = isProductionRuntime();

  if (production && (!upstashUrl || !upstashToken)) {
    if (onLimiterError === "open") return { allowed: true };
    if (isDeployedProduction()) {
      console.error(
        "[rate-limit] UPSTASH_REDIS_REST_URL/TOKEN required in production"
      );
      return { allowed: false, retryAfterMs: 60_000 };
    }
    if (!warnedLocalMemoryLimiter) {
      warnedLocalMemoryLimiter = true;
      console.warn(
        "[rate-limit] Upstash is not set. This local production process is using the in-memory limiter. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN before deploying."
      );
    }
  }

  if (upstashUrl && upstashToken) {
    try {
      const { Ratelimit } = await import("@upstash/ratelimit");
      const { Redis } = await import("@upstash/redis");
      const ratelimit = new Ratelimit({
        redis: new Redis({ url: upstashUrl, token: upstashToken }),
        limiter: Ratelimit.slidingWindow(limit, "1 h"),
        prefix,
      });
      const result = await ratelimit.limit(key);
      return {
        allowed: result.success,
        retryAfterMs: result.success ? undefined : result.reset - Date.now(),
      };
    } catch (error) {
      console.error("[rate-limit] Upstash error", error);
      if (onLimiterError === "open") return { allowed: true };
      if (production) {
        return { allowed: false, retryAfterMs: 60_000 };
      }
      // Fall through to memory limiter in development only.
    }
  }

  const now = Date.now();
  const bucket = memoryBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }

  if (bucket.count >= limit) {
    return { allowed: false, retryAfterMs: bucket.resetAt - now };
  }

  bucket.count += 1;
  return { allowed: true };
}

export async function rateLimitContactRequest(
  identifier: string,
  limit = 5,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(`contact:${identifier}`, "fch-contact", limit, windowMs);
}

export async function rateLimitJoinRequest(
  identifier: string,
  limit = 10,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(`join:${identifier}`, "fch-join", limit, windowMs);
}

/** Shepherd AI chat — per user (or IP fallback), ~30 messages / hour. */
export async function rateLimitShepherdRequest(
  identifier: string,
  limit = 30,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(
    `shepherd:${identifier}`,
    "fch-shepherd",
    limit,
    windowMs
  );
}

/** Full church bank details for an anonymous donor completing a transfer. */
export async function rateLimitDonationPaymentDetails(
  identifier: string,
  limit = 20,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(
    `donation-payment-details:${identifier}`,
    "fch-donation-payment-details",
    limit,
    windowMs
  );
}

/** Public donation checkout — abuse / card-testing protection. */
export async function rateLimitDonationCheckout(
  identifier: string,
  limit = 20,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(
    `donation-checkout:${identifier}`,
    "fch-donation-checkout",
    limit,
    windowMs
  );
}

export async function rateLimitSubscriptionRequest(
  identifier: string,
  limit = 10,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(
    `subscription:${identifier}`,
    "fch-subscription",
    limit,
    windowMs
  );
}

/** Authenticated uploads — blunt force / storage abuse. */
export async function rateLimitUploadRequest(
  identifier: string,
  limit = 60,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(`upload:${identifier}`, "fch-upload", limit, windowMs);
}

export async function rateLimitAuthSync(
  identifier: string,
  limit = 30,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(`auth-sync:${identifier}`, "fch-auth-sync", limit, windowMs);
}

export async function rateLimitEmailSend(
  identifier: string,
  limit = 20,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(`email:${identifier}`, "fch-email", limit, windowMs);
}

export async function rateLimitChatMessage(
  identifier: string,
  limit = 60,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(`chat:${identifier}`, "fch-chat", limit, windowMs);
}

export async function rateLimitLike(
  identifier: string,
  limit = 120,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(`like:${identifier}`, "fch-like", limit, windowMs);
}

export async function rateLimitCookieConsent(
  identifier: string,
  limit = 30,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(`cookie:${identifier}`, "fch-cookie", limit, windowMs);
}

export async function rateLimitDomainResolve(
  identifier: string,
  limit = 120,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(
    `domain-resolve:${identifier}`,
    "fch-domain-resolve",
    limit,
    windowMs,
    "open"
  );
}

export async function rateLimitCustomDomain(
  identifier: string,
  limit = 20,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(
    `custom-domain:${identifier}`,
    "fch-cdomain",
    limit,
    windowMs
  );
}

export async function rateLimitPaymentVerify(
  identifier: string,
  limit = 30,
  windowMs = 60 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterMs?: number }> {
  return rateLimitByKey(
    `payment-verify:${identifier}`,
    "fch-payment-verify",
    limit,
    windowMs
  );
}
