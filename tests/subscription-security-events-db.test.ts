import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mock } from "node:test";
import test from "node:test";
import pg from "pg";

import { normalizeDatabaseUrl } from "../src/db/normalize-database-url.ts";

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

const databaseUrl = process.env.DATABASE_URL ?? "";
const databaseName = new URL(databaseUrl || "postgres:///missing").pathname.replace(
  /^\//,
  ""
);

let currentClerkId: string | null = null;

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({ userId: currentClerkId }),
    verifyToken: async () => ({ sub: currentClerkId }),
    clerkClient: async () => ({
      users: {
        getUser: async () => ({
          primaryPhoneNumber: null,
          phoneNumbers: [],
        }),
      },
    }),
  },
});

mock.module("next/headers", {
  namedExports: {
    headers: async () => new Headers(),
    cookies: async () => ({
      get: () => undefined,
      getAll: () => [],
    }),
  },
});

type MockSubscription = {
  id: string;
  plan_id: string;
  status: string;
  customer_id?: string | null;
  current_start?: number;
  current_end?: number;
  start_at?: number | null;
  notes?: Record<string, string>;
  created_at: number;
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("subscription and Razorpay lifecycle writes tenant-scoped security events", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  process.env.CLERK_SECRET_KEY ??= "test_clerk_secret";
  process.env.RAZORPAY_KEY ??= "rzp_test_security";
  process.env.RAZORPAY_SECRET_KEY ??= "security_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET ??= "security_webhook_secret";
  process.env.RAZORPAY_SUBSCRIPTION_TOTAL_COUNT ??= "120";
  process.env.RAZORPAY_STARTER_MONTHLY_PLAN_ID ??= "plan_security_starter_monthly";
  process.env.RAZORPAY_STARTER_MONTHLY_OFFER_PLAN_ID ??=
    "plan_security_starter_monthly_offer";
  process.env.RAZORPAY_PRO_MONTHLY_PLAN_ID ??= "plan_security_pro_monthly";
  process.env.RAZORPAY_PRO_MONTHLY_OFFER_PLAN_ID ??=
    "plan_security_pro_monthly_offer";

  const { getRazorpayPlanId } = await import(
    "../src/lib/payments/razorpay-subscriptions.ts"
  );
  const starterPlanId = getRazorpayPlanId("starter", "monthly").razorpayPlanId;
  const expectedAmount = 99900;

  const mockState = {
    createCount: 0,
    nextCreate: { kind: "ok" } as
      | { kind: "ok" }
      | { kind: "timeout" }
      | { kind: "http"; status: number },
    planAmount: expectedAmount,
    subscriptions: new Map<string, MockSubscription>(),
    invoices: new Map<string, Array<Record<string, unknown>>>(),
    payments: new Map<string, Record<string, unknown>>(),
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (!url.startsWith("https://api.razorpay.com/")) {
      return originalFetch(input, init);
    }
    const parsed = new URL(url);
    const method = (init?.method ?? "GET").toUpperCase();
    const path = parsed.pathname.replace(/^\/v1/, "");

    if (method === "GET" && path.startsWith("/plans/")) {
      return jsonResponse(200, {
        id: decodeURIComponent(path.slice("/plans/".length)),
        period: "monthly",
        interval: 1,
        item: { amount: mockState.planAmount, currency: "INR" },
      });
    }
    if (method === "GET" && path.startsWith("/subscriptions/")) {
      const id = decodeURIComponent(path.slice("/subscriptions/".length));
      const subscription = mockState.subscriptions.get(id);
      if (!subscription) {
        return jsonResponse(404, { error: { description: "not found" } });
      }
      return jsonResponse(200, subscription);
    }
    if (method === "GET" && path === "/subscriptions") {
      return jsonResponse(200, {
        items: [...mockState.subscriptions.values()],
        count: mockState.subscriptions.size,
      });
    }
    if (method === "GET" && path === "/invoices") {
      const subscriptionId = parsed.searchParams.get("subscription_id") ?? "";
      const paymentId = parsed.searchParams.get("payment_id") ?? "";
      if (paymentId) {
        const invoice = [...mockState.invoices.values()]
          .flat()
          .find((item) => item.payment_id === paymentId);
        return jsonResponse(200, { items: invoice ? [invoice] : [] });
      }
      return jsonResponse(200, {
        items: mockState.invoices.get(subscriptionId) ?? [],
      });
    }
    if (method === "GET" && path.startsWith("/invoices/")) {
      const id = decodeURIComponent(path.slice("/invoices/".length));
      const invoice = [...mockState.invoices.values()]
        .flat()
        .find((item) => item.id === id);
      return invoice
        ? jsonResponse(200, invoice)
        : jsonResponse(404, { error: { description: "not found" } });
    }
    if (method === "GET" && path.startsWith("/payments/")) {
      const id = decodeURIComponent(path.slice("/payments/".length));
      return jsonResponse(
        200,
        mockState.payments.get(id) ?? {
          id,
          amount: expectedAmount,
          amount_refunded: 0,
          currency: "INR",
          status: "captured",
          invoice_id: null,
        }
      );
    }
    if (method === "POST" && path === "/customers") {
      return jsonResponse(200, { id: "cust_security" });
    }
    if (method === "POST" && path === "/subscriptions") {
      mockState.createCount += 1;
      if (mockState.nextCreate.kind === "timeout") {
        throw new TypeError("fetch failed");
      }
      if (mockState.nextCreate.kind === "http") {
        return jsonResponse(mockState.nextCreate.status, {
          error: {
            code: "BAD_REQUEST_ERROR",
            description: "provider rejected",
            reason: "input_validation_failed",
          },
        });
      }
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      const created: MockSubscription = {
        id: `sub_security_${mockState.createCount}_${Date.now()}`,
        plan_id: String(body.plan_id ?? starterPlanId),
        status: "created",
        notes: (body.notes ?? {}) as Record<string, string>,
        created_at: Math.floor(Date.now() / 1000),
      };
      mockState.subscriptions.set(created.id, created);
      return jsonResponse(200, created);
    }
    if (method === "POST" && path.endsWith("/cancel")) {
      const id = decodeURIComponent(
        path.slice("/subscriptions/".length, path.length - "/cancel".length)
      );
      const subscription = mockState.subscriptions.get(id);
      if (!subscription) {
        return jsonResponse(404, { error: { description: "not found" } });
      }
      subscription.status = "cancelled";
      return jsonResponse(200, subscription);
    }
    return jsonResponse(500, {
      error: { description: `unmocked ${method} ${path}` },
    });
  };

  const { POST: createPost } = await import(
    "../src/app/api/subscription/razorpay/create/route.ts"
  );
  const { POST: verifyPost } = await import(
    "../src/app/api/subscription/razorpay/verify/route.ts"
  );
  const { POST: webhookPost } = await import(
    "../src/app/api/webhooks/razorpay/route.ts"
  );
  const { applyRazorpayRefundOrDisputeEvent } = await import(
    "../src/lib/subscription/razorpay-refund-server.ts"
  );
  const { reconcileOrganizationBilling } = await import(
    "../src/lib/subscription/razorpay-subscription-server.ts"
  );

  const stamp = `${Date.now()}`;
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const eventIds: string[] = [];

  t.after(async () => {
    globalThis.fetch = originalFetch;
    try {
      if (eventIds.length > 0) {
        await client.query(
          `delete from subscription_webhook_events where event_id = any($1::text[])`,
          [eventIds]
        );
      }
      if (orgIds.length > 0) {
        await client.query(
          `delete from security_events where organization_id = any($1::uuid[])`,
          [orgIds]
        );
        await client.query(
          `delete from billing_receipts where organization_id = any($1::uuid[])`,
          [orgIds]
        );
        await client.query(
          `delete from subscription_checkout_attempts where organization_id = any($1::uuid[])`,
          [orgIds]
        );
        await client.query(
          `delete from organization_memberships where organization_id = any($1::uuid[])`,
          [orgIds]
        );
        await client.query(
          `delete from subscriptions where organization_id = any($1::uuid[])`,
          [orgIds]
        );
        await client.query(`delete from organizations where id = any($1::uuid[])`, [
          orgIds,
        ]);
      }
      await client.query(
        `delete from security_events where event_type like 'subscription.%' and organization_id is null and created_at > now() - interval '1 hour'`
      );
      if (userIds.length > 0) {
        await client.query(`delete from users where id = any($1::uuid[])`, [userIds]);
      }
    } finally {
      await client.end();
      try {
        const { getPool } = await import("../src/db/index.ts");
        await getPool().end();
      } catch {
        // Pool may already be closed.
      }
    }
  });

  async function createAdmin(label: string) {
    const user = await client.query(
      `insert into users (email, clerk_id, first_name, last_name, organization_id)
       values ($1, $2, 'Bill', $3, null) returning id, clerk_id`,
      [`${label}-${stamp}@sub-events.test`, `sub_evt_${label}_${stamp}`, label]
    );
    const userId = user.rows[0].id as string;
    userIds.push(userId);
    const org = await client.query(
      `insert into organizations (name, owner_id) values ($1, $2) returning id`,
      [`Sub Events ${label} ${stamp}`, userId]
    );
    const organizationId = org.rows[0].id as string;
    orgIds.push(organizationId);
    await client.query(`update users set organization_id = $1 where id = $2`, [
      organizationId,
      userId,
    ]);
    await client.query(
      `insert into organization_memberships (organization_id, user_id, role, status)
       values ($1, $2, 'org_admin', 'active')`,
      [organizationId, userId]
    );
    await client.query(
      `insert into subscriptions (organization_id, plan_id, status)
       values ($1, 'free', 'active')`,
      [organizationId]
    );
    return {
      userId,
      clerkId: user.rows[0].clerk_id as string,
      organizationId,
    };
  }

  async function eventsFor(organizationId: string, eventType?: string) {
    const result = eventType
      ? await client.query(
          `select event_type, outcome, organization_id, actor_kind, actor_role, metadata, webhook_signature_valid
           from security_events
           where organization_id = $1 and event_type = $2
           order by created_at`,
          [organizationId, eventType]
        )
      : await client.query(
          `select event_type, outcome, organization_id, actor_kind, actor_role, metadata, webhook_signature_valid
           from security_events
           where organization_id = $1
           order by created_at`,
          [organizationId]
        );
    return result.rows as Array<{
      event_type: string;
      outcome: string;
      organization_id: string;
      actor_kind: string;
      actor_role: string | null;
      metadata: Record<string, unknown>;
      webhook_signature_valid: boolean | null;
    }>;
  }

  function authedRequest(path: string, body: unknown) {
    return new Request(`http://localhost${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-token",
      },
      body: JSON.stringify(body),
    });
  }

  function signWebhook(payload: string) {
    return createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET ?? "")
      .update(payload)
      .digest("hex");
  }

  function signPayment(paymentId: string, subscriptionId: string) {
    return createHmac("sha256", process.env.RAZORPAY_SECRET_KEY ?? "")
      .update(`${paymentId}|${subscriptionId}`)
      .digest("hex");
  }

  const owner = await createAdmin("owner");
  const outsider = await createAdmin("outsider");

  currentClerkId = owner.clerkId;
  const created = await createPost(
    authedRequest("/api/subscription/razorpay/create", {
      planId: "starter",
      organizationId: owner.organizationId,
      billingInterval: "monthly",
    })
  );
  const createdBody = (await created.json()) as { subscriptionId?: string };
  assert.equal(created.status, 200);
  assert.ok(createdBody.subscriptionId);
  const initiated = await eventsFor(
    owner.organizationId,
    "subscription.checkout.initiated"
  );
  const checkoutCreated = await eventsFor(
    owner.organizationId,
    "subscription.checkout.created"
  );
  assert.equal(initiated.length >= 1, true);
  assert.equal(checkoutCreated.length, 1);
  assert.equal(checkoutCreated[0]?.actor_role, "org_admin");
  assert.equal(
    JSON.stringify(checkoutCreated[0]?.metadata ?? {}).includes("security_secret"),
    false
  );

  mockState.nextCreate = { kind: "http", status: 400 };
  const failedOwner = await createAdmin("failed");
  currentClerkId = failedOwner.clerkId;
  const failed = await createPost(
    authedRequest("/api/subscription/razorpay/create", {
      planId: "starter",
      organizationId: failedOwner.organizationId,
    })
  );
  assert.equal(failed.status >= 400, true);
  const failedEvents = await eventsFor(
    failedOwner.organizationId,
    "subscription.checkout.failed"
  );
  assert.equal(failedEvents.length >= 1, true);

  mockState.nextCreate = { kind: "timeout" };
  const unknownOwner = await createAdmin("unknown");
  currentClerkId = unknownOwner.clerkId;
  const unknown = await createPost(
    authedRequest("/api/subscription/razorpay/create", {
      planId: "starter",
      organizationId: unknownOwner.organizationId,
    })
  );
  assert.equal(unknown.status, 202);
  const unknownEvents = await eventsFor(
    unknownOwner.organizationId,
    "subscription.checkout.unknown_outcome"
  );
  assert.equal(unknownEvents.length >= 1, true);
  mockState.nextCreate = { kind: "ok" };

  mockState.planAmount = 1;
  const amountOwner = await createAdmin("amount");
  currentClerkId = amountOwner.clerkId;
  const amountFailed = await createPost(
    authedRequest("/api/subscription/razorpay/create", {
      planId: "starter",
      organizationId: amountOwner.organizationId,
    })
  );
  assert.equal(amountFailed.status >= 400, true);
  const amountEvents = await eventsFor(
    amountOwner.organizationId,
    "subscription.amount_validation.failed"
  );
  assert.equal(amountEvents.length >= 1, true);
  mockState.planAmount = expectedAmount;

  currentClerkId = outsider.clerkId;
  const cross = await createPost(
    authedRequest("/api/subscription/razorpay/create", {
      planId: "starter",
      organizationId: owner.organizationId,
    })
  );
  assert.equal(cross.status, 403);
  const crossEvents = await eventsFor(
    outsider.organizationId,
    "subscription.cross_tenant_access_denied"
  );
  assert.equal(crossEvents.length >= 1, true);
  assert.equal(crossEvents[0]?.organization_id, outsider.organizationId);

  const unpaidId = createdBody.subscriptionId!;
  currentClerkId = owner.clerkId;
  const unpaidVerify = await verifyPost(
    authedRequest("/api/subscription/razorpay/verify", {
      organizationId: owner.organizationId,
      subscriptionId: unpaidId,
      paymentId: "pay_unpaid",
      signature: signPayment("pay_unpaid", unpaidId),
    })
  );
  assert.equal(unpaidVerify.status === 200 || unpaidVerify.status === 409, true);
  const unpaidBody = (await unpaidVerify.json()) as { verified?: boolean; pending?: boolean };
  if (unpaidVerify.status === 200) {
    assert.equal(unpaidBody.pending, true);
  }
  const activatedBeforePay = await eventsFor(
    owner.organizationId,
    "subscription.activated"
  );
  assert.equal(activatedBeforePay.length, 0);
  const verifiedBeforePay = await eventsFor(
    owner.organizationId,
    "subscription.payment.verified"
  );
  assert.equal(verifiedBeforePay.length, 0);

  const badSig = await verifyPost(
    authedRequest("/api/subscription/razorpay/verify", {
      organizationId: owner.organizationId,
      subscriptionId: unpaidId,
      paymentId: "pay_unpaid",
      signature: "00".repeat(32),
    })
  );
  assert.equal(badSig.status, 400);
  const sigEvents = await eventsFor(
    owner.organizationId,
    "subscription.verification.signature_failed"
  );
  assert.equal(sigEvents.length >= 1, true);

  const live = mockState.subscriptions.get(unpaidId)!;
  live.status = "active";
  live.current_start = Math.floor(Date.now() / 1000) - 60;
  live.current_end = Math.floor(Date.now() / 1000) + 86400 * 20;
  mockState.invoices.set(unpaidId, [
    {
      id: "inv_security_1",
      status: "paid",
      amount: expectedAmount,
      currency: "INR",
      payment_id: "pay_security_1",
      subscription_id: unpaidId,
      paid_at: Math.floor(Date.now() / 1000),
    },
  ]);
  const verified = await verifyPost(
    authedRequest("/api/subscription/razorpay/verify", {
      organizationId: owner.organizationId,
      subscriptionId: unpaidId,
      paymentId: "pay_security_1",
      signature: signPayment("pay_security_1", unpaidId),
    })
  );
  assert.equal(verified.status, 200);
  const verifiedEvents = await eventsFor(
    owner.organizationId,
    "subscription.payment.verified"
  );
  const activated = await eventsFor(owner.organizationId, "subscription.activated");
  assert.equal(verifiedEvents.length >= 1, true);
  assert.equal(activated.length >= 1, true);
  assert.equal(activated[0]?.organization_id, owner.organizationId);

  const duplicateVerify = await verifyPost(
    authedRequest("/api/subscription/razorpay/verify", {
      organizationId: owner.organizationId,
      subscriptionId: unpaidId,
      paymentId: "pay_security_1",
      signature: signPayment("pay_security_1", unpaidId),
    })
  );
  assert.equal(duplicateVerify.status, 200);
  const receipts = await client.query(
    `select count(*)::int as count from billing_receipts where organization_id = $1`,
    [owner.organizationId]
  );
  assert.equal(receipts.rows[0].count, 1);

  const invalidWebhook = await webhookPost(
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": "deadbeef",
      },
      body: JSON.stringify({
        id: "evt_invalid",
        event: "subscription.charged",
        payload: {
          subscription: {
            entity: { id: unpaidId, notes: { organizationId: owner.organizationId } },
          },
        },
      }),
    })
  );
  assert.equal(invalidWebhook.status, 400);
  const invalidSig = await client.query(
    `select organization_id, webhook_signature_valid, actor_kind
     from security_events
     where event_type = 'subscription.webhook.signature_failed'
     order by created_at desc
     limit 1`
  );
  assert.equal(invalidSig.rows[0]?.organization_id, null);
  assert.equal(invalidSig.rows[0]?.webhook_signature_valid, false);
  assert.equal(invalidSig.rows[0]?.actor_kind, "system");

  const webhookEventId = `evt_security_${stamp}`;
  eventIds.push(webhookEventId);
  const webhookPayload = JSON.stringify({
    id: webhookEventId,
    event: "subscription.charged",
    payload: { subscription: { entity: live } },
  });
  const webhookOk = await webhookPost(
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": signWebhook(webhookPayload),
      },
      body: webhookPayload,
    })
  );
  assert.equal(webhookOk.status, 200);
  const processed = await client.query(
    `select count(*)::int as count from security_events
     where event_type = 'subscription.webhook.processed' and webhook_event_id = $1`,
    [webhookEventId]
  );
  assert.equal(processed.rows[0].count, 1);

  const webhookRetry = await webhookPost(
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": signWebhook(webhookPayload),
      },
      body: webhookPayload,
    })
  );
  assert.equal(webhookRetry.status, 200);
  const processedAgain = await client.query(
    `select count(*)::int as count from security_events
     where event_type = 'subscription.webhook.processed' and webhook_event_id = $1`,
    [webhookEventId]
  );
  assert.equal(processedAgain.rows[0].count, 1);
  const duplicate = await client.query(
    `select count(*)::int as count from security_events
     where event_type = 'subscription.webhook.duplicate_received' and webhook_event_id = $1`,
    [webhookEventId]
  );
  assert.equal(duplicate.rows[0].count, 1);
  const receiptsAfterRetry = await client.query(
    `select count(*)::int as count from billing_receipts where organization_id = $1`,
    [owner.organizationId]
  );
  assert.equal(receiptsAfterRetry.rows[0].count, 1);

  const failEventId = `evt_fail_${stamp}`;
  eventIds.push(failEventId);
  const failPayload = JSON.stringify({
    id: failEventId,
    event: "subscription.charged",
    payload: { subscription: { entity: { id: "sub_missing_security" } } },
  });
  const failedWebhook = await webhookPost(
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": signWebhook(failPayload),
      },
      body: failPayload,
    })
  );
  assert.equal(failedWebhook.status, 500);
  const failedProcessing = await client.query(
    `select count(*)::int as count from security_events
     where event_type = 'subscription.webhook.processing_failed' and webhook_event_id = $1`,
    [failEventId]
  );
  assert.equal(failedProcessing.rows[0].count >= 1, true);

  mockState.payments.set("pay_security_1", {
    id: "pay_security_1",
    amount: expectedAmount,
    amount_refunded: expectedAmount,
    currency: "INR",
    status: "captured",
    invoice_id: "inv_security_1",
    refund_status: "full",
  });
  const refundCreatedEventId = `evt_refund_created_${stamp}`;
  eventIds.push(refundCreatedEventId);
  const refundCreatedPayload = JSON.stringify({
    id: refundCreatedEventId,
    event: "refund.created",
    payload: {
      payment: {
        entity: {
          id: "pay_security_1",
          amount: expectedAmount,
          currency: "INR",
          invoice_id: "inv_security_1",
          amount_refunded: 0,
          refund_status: null,
        },
      },
      refund: {
        entity: {
          id: "rfnd_security_1",
          amount: expectedAmount,
          payment_id: "pay_security_1",
          status: "pending",
        },
      },
    },
  });
  const refundCreatedResponse = await webhookPost(
    new Request("http://localhost/api/webhooks/razorpay", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": signWebhook(refundCreatedPayload),
      },
      body: refundCreatedPayload,
    })
  );
  assert.equal(refundCreatedResponse.status, 200);
  const refundCreatedEvents = await eventsFor(
    owner.organizationId,
    "subscription.refund.created"
  );
  assert.equal(refundCreatedEvents.length >= 1, true);

  await applyRazorpayRefundOrDisputeEvent({
    event: "refund.processed",
    payload: {
      payment: {
        entity: {
          id: "pay_security_1",
          amount: expectedAmount,
          currency: "INR",
          invoice_id: "inv_security_1",
          amount_refunded: expectedAmount,
          refund_status: "full",
        },
      },
      refund: {
        entity: {
          id: "rfnd_security_1",
          amount: expectedAmount,
          payment_id: "pay_security_1",
          status: "processed",
        },
      },
    },
  });
  const refundProcessedEvents = await eventsFor(
    owner.organizationId,
    "subscription.refund.processed"
  );
  assert.equal(refundProcessedEvents.length >= 1, true);
  const suspended = await eventsFor(
    owner.organizationId,
    "subscription.entitlement.suspended"
  );
  assert.equal(suspended.length >= 1, true);
  const held = await client.query(
    `select status from subscriptions where organization_id = $1`,
    [owner.organizationId]
  );
  assert.equal(held.rows[0].status, "incomplete");

  await applyRazorpayRefundOrDisputeEvent({
    event: "payment.dispute.created",
    payload: {
      payment: {
        entity: {
          id: "pay_security_1",
          amount: expectedAmount,
          currency: "INR",
          invoice_id: "inv_security_1",
        },
      },
      dispute: {
        entity: {
          id: "disp_security_1",
          payment_id: "pay_security_1",
          amount: expectedAmount,
          status: "open",
        },
      },
    },
  });
  const disputeCreated = await eventsFor(
    owner.organizationId,
    "subscription.dispute.created"
  );
  assert.equal(disputeCreated.length >= 1, true);
  const stillHeld = await client.query(
    `select status from subscriptions where organization_id = $1`,
    [owner.organizationId]
  );
  assert.equal(stillHeld.rows[0].status, "incomplete");

  await applyRazorpayRefundOrDisputeEvent({
    event: "payment.dispute.won",
    payload: {
      payment: {
        entity: {
          id: "pay_security_1",
          amount: expectedAmount,
          currency: "INR",
          invoice_id: "inv_security_1",
        },
      },
      dispute: {
        entity: {
          id: "disp_security_1",
          payment_id: "pay_security_1",
          amount: expectedAmount,
          status: "won",
        },
      },
    },
  });
  const disputeWon = await eventsFor(
    owner.organizationId,
    "subscription.dispute.won"
  );
  assert.equal(disputeWon.length >= 1, true);
  const afterWin = await client.query(
    `select status from subscriptions where organization_id = $1`,
    [owner.organizationId]
  );
  assert.equal(afterWin.rows[0].status, "incomplete");

  await applyRazorpayRefundOrDisputeEvent({
    event: "refund.failed",
    payload: {
      payment: {
        entity: {
          id: "pay_security_1",
          amount: expectedAmount,
          currency: "INR",
          invoice_id: "inv_security_1",
          amount_refunded: expectedAmount,
          refund_status: "full",
        },
      },
      refund: {
        entity: {
          id: "rfnd_security_1",
          amount: expectedAmount,
          payment_id: "pay_security_1",
          status: "failed",
        },
      },
    },
  });
  const refundFailedEvents = await eventsFor(
    owner.organizationId,
    "subscription.refund.failed"
  );
  assert.equal(refundFailedEvents.length >= 1, true);
  const afterFailedRefund = await client.query(
    `select status from subscriptions where organization_id = $1`,
    [owner.organizationId]
  );
  assert.equal(afterFailedRefund.rows[0].status, "incomplete");

  const mismatchOwner = await createAdmin("mismatch");
  const mismatchSubId = `sub_mismatch_${stamp}`;
  mockState.subscriptions.set(mismatchSubId, {
    id: mismatchSubId,
    plan_id: starterPlanId,
    status: "created",
    created_at: Math.floor(Date.now() / 1000),
  });
  await client.query(
    `update subscriptions
     set plan_id = 'starter', status = 'active', provider = 'razorpay',
         razorpay_subscription_id = $2, razorpay_plan_id = $3,
         current_period_end = now() + interval '20 days'
     where organization_id = $1`,
    [mismatchOwner.organizationId, mismatchSubId, starterPlanId]
  );
  await reconcileOrganizationBilling(mismatchOwner.organizationId);
  const mismatchEvents = await eventsFor(
    mismatchOwner.organizationId,
    "subscription.reconciliation.mismatch"
  );
  assert.equal(mismatchEvents.length >= 1, true);
  const mismatchStatus = await client.query(
    `select status, plan_id from subscriptions where organization_id = $1`,
    [mismatchOwner.organizationId]
  );
  assert.notEqual(mismatchStatus.rows[0].plan_id, "professional");

  const matchOwner = await createAdmin("match");
  const matchSubId = `sub_match_${stamp}`;
  mockState.subscriptions.set(matchSubId, {
    id: matchSubId,
    plan_id: starterPlanId,
    status: "active",
    current_start: Math.floor(Date.now() / 1000) - 60,
    current_end: Math.floor(Date.now() / 1000) + 86400 * 20,
    created_at: Math.floor(Date.now() / 1000),
  });
  await client.query(
    `update subscriptions
     set plan_id = 'starter', status = 'active', provider = 'razorpay',
         billing_interval = 'monthly',
         razorpay_subscription_id = $2, razorpay_plan_id = $3,
         current_period_end = now() + interval '20 days'
     where organization_id = $1`,
    [matchOwner.organizationId, matchSubId, starterPlanId]
  );
  await reconcileOrganizationBilling(matchOwner.organizationId);
  const matchMismatches = await eventsFor(
    matchOwner.organizationId,
    "subscription.reconciliation.mismatch"
  );
  assert.equal(matchMismatches.length, 0);
});
