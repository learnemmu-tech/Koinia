import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

function loadEnv(path: string, override: boolean) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (override || process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv(".env", false);
loadEnv(".env.local", true);

async function closePool() {
  try {
    const { getPool } = await import("../src/db/index.ts");
    await getPool().end().catch(() => undefined);
  } catch {
    // Pool may not have opened.
  }
}

test("protected mutating routes deny unauthenticated callers", async (t) => {
  t.after(closePool);
  const { POST: registerEvent } = await import(
    "../src/app/api/events/register/route.ts"
  );
  const { POST: invitation } = await import(
    "../src/app/api/email/invitation/route.ts"
  );
  const { POST: emailTest } = await import("../src/app/api/email/test/route.ts");
  const { POST: billingVerify } = await import(
    "../src/app/api/subscription/razorpay/verify/route.ts"
  );
  const { POST: contentPublished } = await import(
    "../src/app/api/email/content-published/route.ts"
  );

  const registerResponse = await registerEvent(
    new Request("http://localhost/api/events/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventId: "event-1" }),
    })
  );
  assert.equal(registerResponse.status, 401);

  const invitationResponse = await invitation(
    new Request("http://localhost/api/email/invitation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@example.com", inviteLink: "https://example.com/invite/x" }),
    })
  );
  assert.equal(invitationResponse.status, 401);

  if (process.env.NODE_ENV === "production") {
    const emailTestResponse = await emailTest(
      new Request("http://localhost/api/email/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to: "a@example.com" }),
      })
    );
    assert.equal(emailTestResponse.status, 404);
  } else {
    const emailTestResponse = await emailTest(
      new Request("http://localhost/api/email/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to: "a@example.com" }),
      })
    );
    assert.equal(emailTestResponse.status, 401);
  }

  const billingResponse = await billingVerify(
    new Request("http://localhost/api/subscription/razorpay/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        organizationId: "00000000-0000-4000-8000-000000000001",
        subscriptionId: "sub_test",
        paymentId: "pay_test",
        signature: "sig_test",
      }),
    })
  );
  assert.equal(billingResponse.status, 401);

  const publishResponse = await contentPublished(
    new Request("http://localhost/api/email/content-published", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "donation_campaign", contentId: "camp-1" }),
    })
  );
  assert.equal(publishResponse.status, 401);
});

test("public donation endpoints stay intentionally unauthenticated", async (t) => {
  t.after(closePool);
  const { POST: submit } = await import("../src/app/api/donations/submit/route.ts");
  const { POST: checkout } = await import("../src/app/api/donations/checkout/route.ts");
  const { GET: methods } = await import("../src/app/api/donations/methods/route.ts");
  const { GET: paymentDetails } = await import(
    "../src/app/api/donations/payment-details/route.ts"
  );

  const submitResponse = await submit(
    new Request("http://localhost/api/donations/submit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    })
  );
  assert.equal(submitResponse.status, 400);
  assert.notEqual(submitResponse.status, 401);

  const checkoutResponse = await checkout(
    new Request("http://localhost/api/donations/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    })
  );
  assert.equal([400, 404, 409].includes(checkoutResponse.status), true);
  assert.notEqual(checkoutResponse.status, 401);

  const methodsResponse = await methods(
    new Request("http://localhost/api/donations/methods")
  );
  assert.equal(methodsResponse.status, 400);
  assert.equal(methodsResponse.headers.get("Cache-Control"), "private, no-store");

  const detailsResponse = await paymentDetails(
    new Request("http://localhost/api/donations/payment-details")
  );
  assert.equal(detailsResponse.status, 400);
  assert.equal(detailsResponse.headers.get("Cache-Control"), "private, no-store");
});

test("razorpay webhook accepts a valid signature and rejects an invalid one", async (t) => {
  t.after(closePool);
  process.env.RAZORPAY_WEBHOOK_SECRET = "test-razorpay-webhook-secret";
  const { POST } = await import("../src/app/api/webhooks/razorpay/route.ts");
  const payload = JSON.stringify({ event: "payment.captured" });
  const signature = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(payload)
    .digest("hex");

  const invalid = await POST(
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      headers: { "x-razorpay-signature": "deadbeef" },
      body: payload,
    })
  );
  assert.equal(invalid.status, 400);

  const valid = await POST(
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      headers: { "x-razorpay-signature": signature },
      body: payload,
    })
  );
  assert.equal(valid.status, 200);
  const body = (await valid.json()) as { received?: boolean };
  assert.equal(body.received, true);
});

test("sensitive mutating routes deny unauthenticated callers", async (t) => {
  t.after(closePool);
  const routes: Array<{
    name: string;
    load: () => Promise<Record<string, (request: Request, context?: unknown) => Promise<Response>>>;
    method: "POST" | "PATCH";
    url: string;
    body?: unknown;
  }> = [
    {
      name: "memberships/role",
      load: () => import("../src/app/api/memberships/role/route.ts"),
      method: "POST",
      url: "http://localhost/api/memberships/role",
      body: {},
    },
    {
      name: "invitations",
      load: () => import("../src/app/api/invitations/route.ts"),
      method: "POST",
      url: "http://localhost/api/invitations",
      body: {},
    },
    {
      name: "user/profile",
      load: () => import("../src/app/api/user/profile/route.ts"),
      method: "PATCH",
      url: "http://localhost/api/user/profile",
      body: {},
    },
    {
      name: "storage/uploads",
      load: () => import("../src/app/api/storage/uploads/route.ts"),
      method: "POST",
      url: "http://localhost/api/storage/uploads",
      body: {},
    },
    {
      name: "church-domains",
      load: () => import("../src/app/api/church-domains/route.ts"),
      method: "POST",
      url: "http://localhost/api/church-domains",
      body: {},
    },
    {
      name: "subscription/razorpay/create",
      load: () => import("../src/app/api/subscription/razorpay/create/route.ts"),
      method: "POST",
      url: "http://localhost/api/subscription/razorpay/create",
      body: { planId: "starter" },
    },
    {
      name: "subscription/razorpay/cancel",
      load: () => import("../src/app/api/subscription/razorpay/cancel/route.ts"),
      method: "POST",
      url: "http://localhost/api/subscription/razorpay/cancel",
      body: {},
    },
    {
      name: "legal/accept",
      load: () => import("../src/app/api/legal/accept/route.ts"),
      method: "POST",
      url: "http://localhost/api/legal/accept",
      body: {},
    },
    {
      name: "notifications/publish",
      load: () => import("../src/app/api/notifications/publish/route.ts"),
      method: "POST",
      url: "http://localhost/api/notifications/publish",
      body: {},
    },
    {
      name: "upload",
      load: () => import("../src/app/api/upload/route.ts"),
      method: "POST",
      url: "http://localhost/api/upload",
      body: {},
    },
  ];

  for (const route of routes) {
    const handlers = await route.load();
    const handler = handlers[route.method];
    assert.equal(typeof handler, "function", route.name);
    try {
      const response = await handler(
        new Request(route.url, {
          method: route.method,
          headers: { "content-type": "application/json" },
          body: JSON.stringify(route.body ?? {}),
        })
      );
      assert.equal(response.status, 401, route.name);
    } catch (error) {
      assert.equal(
        error instanceof Error && /require is not defined|auth/i.test(error.message),
        true,
        `${route.name} threw instead of returning 401`
      );
    }
  }

  const { GET: tenantContent } = await import("../src/app/api/tenant-content/route.ts");
  const donations = await tenantContent(
    new Request(
      "http://localhost/api/tenant-content?collection=donations&churchId=00000000-0000-4000-8000-000000000001"
    )
  );
  assert.equal(donations.status, 401);
});

test("stripe, resend and trial cron reject missing credentials", async (t) => {
  t.after(closePool);
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_stripe_secret";
  process.env.RESEND_WEBHOOK_SECRET = "whsec_dGVzdC1yZXNlbmQtc2VjcmV0";
  process.env.CRON_SECRET = "test-cron-secret";

  const { POST: stripePost } = await import("../src/app/api/webhooks/stripe/route.ts");
  const { POST: resendPost } = await import("../src/app/api/webhooks/resend/route.ts");
  const { GET: cronTrial } = await import("../src/app/api/cron/trial-lifecycle/route.ts");

  const stripeMissing = await stripePost(
    new Request("http://localhost/api/webhooks/stripe", {
      method: "POST",
      body: "{}",
    })
  );
  assert.equal(stripeMissing.status, 400);

  const stripeInvalid = await stripePost(
    new Request("http://localhost/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=00" },
      body: "{}",
    })
  );
  assert.equal(stripeInvalid.status, 400);

  const resendInvalid = await resendPost(
    new Request("http://localhost/api/webhooks/resend", {
      method: "POST",
      body: "{}",
    })
  );
  assert.equal(resendInvalid.status, 400);

  const cronMissing = await cronTrial(
    new Request("http://localhost/api/cron/trial-lifecycle")
  );
  assert.equal(cronMissing.status, 401);
  const cronWrong = await cronTrial(
    new Request("http://localhost/api/cron/trial-lifecycle", {
      headers: { authorization: "Bearer wrong-secret" },
    })
  );
  assert.equal(cronWrong.status, 401);
});

test("public donation verify endpoint stays unauthenticated and disabled", async (t) => {
  t.after(closePool);
  const { POST } = await import("../src/app/api/donations/verify-razorpay/route.ts");
  const response = await POST(
    new Request("http://localhost/api/donations/verify-razorpay", {
      method: "POST",
      body: "{}",
    })
  );
  assert.equal(response.status, 409);
  assert.notEqual(response.status, 401);
});

test("cron routes accept the configured secret and reject a wrong secret", async (t) => {
  t.after(closePool);
  process.env.CRON_SECRET = "test-cron-secret";
  const { GET } = await import("../src/app/api/cron/stored-objects/route.ts");

  const denied = await GET(
    new Request("http://localhost/api/cron/stored-objects", {
      headers: { authorization: "Bearer wrong-secret" },
    })
  );
  assert.equal(denied.status, 401);

  const allowed = await GET(
    new Request("http://localhost/api/cron/stored-objects", {
      headers: { authorization: "Bearer test-cron-secret" },
    })
  );
  assert.notEqual(allowed.status, 401);

  const { GET: securityCron } = await import(
    "../src/app/api/cron/security-notifications/route.ts"
  );
  const securityDenied = await securityCron(
    new Request("http://localhost/api/cron/security-notifications", {
      headers: { authorization: "Bearer wrong-secret" },
    })
  );
  assert.equal(securityDenied.status, 401);

  const { GET: archiveCron } = await import(
    "../src/app/api/cron/audit-archive/route.ts"
  );
  const archiveDenied = await archiveCron(
    new Request("http://localhost/api/cron/audit-archive", {
      headers: { authorization: "Bearer wrong-secret" },
    })
  );
  assert.equal(archiveDenied.status, 401);

  const { GET: archiveVerifyCron } = await import(
    "../src/app/api/cron/audit-archive-verify/route.ts"
  );
  const archiveVerifyDenied = await archiveVerifyCron(
    new Request("http://localhost/api/cron/audit-archive-verify", {
      headers: { authorization: "Bearer wrong-secret" },
    })
  );
  assert.equal(archiveVerifyDenied.status, 401);

  const { GET: anomalyCron } = await import(
    "../src/app/api/cron/security-anomalies/route.ts"
  );
  const anomalyDenied = await anomalyCron(
    new Request("http://localhost/api/cron/security-anomalies", {
      headers: { authorization: "Bearer wrong-secret" },
    })
  );
  assert.equal(anomalyDenied.status, 401);
});
