import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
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

type MockState = {
  createCount: number;
  createBodies: Array<Record<string, unknown>>;
  subscriptions: Map<string, MockSubscription>;
  invoices: Map<string, Array<Record<string, unknown>>>;
  nextCreate:
    | { kind: "ok" }
    | { kind: "timeout_after_accept" }
    | { kind: "timeout" }
    | { kind: "http"; status: number };
  lookupFailures: Set<string>;
  listFrom: number[];
  cancelledIds: string[];
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function expectedStarterMonthlyAmount() {
  return 99900;
}

test("FaithSouls Razorpay subscription lifecycle uses PostgreSQL locks and mocked provider HTTP", async (t) => {
  assert.equal(databaseName, "ebenezer_test");
  const client = new pg.Client({
    connectionString: normalizeDatabaseUrl(databaseUrl),
  });
  await client.connect();
  const connected = await client.query("select current_database() as name");
  assert.equal(connected.rows[0].name, "ebenezer_test");

  if (!process.env.RAZORPAY_KEY && !process.env.RAZORPAY_KEY_ID) {
    process.env.RAZORPAY_KEY = "rzp_test_lifecycle";
  }
  if (!process.env.RAZORPAY_SECRET_KEY && !process.env.RAZORPAY_KEY_SECRET) {
    process.env.RAZORPAY_SECRET_KEY = "lifecycle_secret";
  }
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    process.env.RAZORPAY_WEBHOOK_SECRET = "lifecycle_webhook_secret";
  }
  if (!process.env.RAZORPAY_SUBSCRIPTION_TOTAL_COUNT) {
    process.env.RAZORPAY_SUBSCRIPTION_TOTAL_COUNT = "120";
  }
  process.env.RAZORPAY_STARTER_MONTHLY_PLAN_ID ??= "plan_lifecycle_starter_monthly";
  process.env.RAZORPAY_STARTER_MONTHLY_OFFER_PLAN_ID ??=
    "plan_lifecycle_starter_monthly_offer";
  process.env.RAZORPAY_PRO_MONTHLY_PLAN_ID ??= "plan_lifecycle_pro_monthly";
  process.env.RAZORPAY_PRO_MONTHLY_OFFER_PLAN_ID ??=
    "plan_lifecycle_pro_monthly_offer";

  let starterPlanId: string;
  let professionalPlanId: string;
  try {
    const { getRazorpayPlanId } = await import(
      "../src/lib/payments/razorpay-subscriptions.ts"
    );
    starterPlanId = getRazorpayPlanId("starter", "monthly");
    professionalPlanId = getRazorpayPlanId("professional", "monthly");
  } catch (error) {
    await client.end();
    throw error;
  }

  const mock: MockState = {
    createCount: 0,
    createBodies: [],
    subscriptions: new Map(),
    invoices: new Map(),
    nextCreate: { kind: "ok" },
    lookupFailures: new Set(),
    listFrom: [],
    cancelledIds: [],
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
        item: { amount: expectedStarterMonthlyAmount(), currency: "INR" },
      });
    }

    if (method === "GET" && path === "/subscriptions") {
      const from = Number(parsed.searchParams.get("from") ?? "0");
      const to = Number(parsed.searchParams.get("to") ?? `${Math.floor(Date.now() / 1000) + 60}`);
      mock.listFrom.push(from);
      const items = [...mock.subscriptions.values()].filter(
        (item) => item.created_at >= from && item.created_at <= to
      );
      return jsonResponse(200, { items, count: items.length });
    }

    if (method === "GET" && path.startsWith("/subscriptions/")) {
      const id = decodeURIComponent(path.slice("/subscriptions/".length));
      if (mock.lookupFailures.has(id)) {
        return jsonResponse(500, {
          error: { code: "SERVER_ERROR", description: "lookup failed" },
        });
      }
      const subscription = mock.subscriptions.get(id);
      if (!subscription) {
        return jsonResponse(404, {
          error: { code: "BAD_REQUEST_ERROR", description: "not found" },
        });
      }
      return jsonResponse(200, subscription);
    }

    if (method === "GET" && path === "/invoices") {
      const subscriptionId = parsed.searchParams.get("subscription_id") ?? "";
      return jsonResponse(200, {
        items: mock.invoices.get(subscriptionId) ?? [],
      });
    }

    if (method === "GET" && path.startsWith("/payments/")) {
      const id = decodeURIComponent(path.slice("/payments/".length));
      return jsonResponse(200, {
        id,
        amount: expectedStarterMonthlyAmount(),
        currency: "INR",
        status: "captured",
        method: "card",
        card: { last4: "1111", network: "Visa" },
      });
    }

    if (method === "POST" && path === "/subscriptions") {
      mock.createCount += 1;
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >;
      mock.createBodies.push(body);
      if (mock.nextCreate.kind === "timeout") {
        throw new TypeError("fetch failed");
      }
      if (mock.nextCreate.kind === "http") {
        return jsonResponse(mock.nextCreate.status, {
          error: {
            code:
              mock.nextCreate.status === 401
                ? "BAD_REQUEST_ERROR"
                : "BAD_REQUEST_ERROR",
            description: `provider ${mock.nextCreate.status}`,
            reason: "input_validation_failed",
          },
        });
      }
      const notes = (body.notes ?? {}) as Record<string, string>;
      const created: MockSubscription = {
        id: `sub_created_${mock.createCount}_${Date.now()}`,
        plan_id: String(body.plan_id ?? starterPlanId),
        status: "created",
        notes,
        created_at: Math.floor(Date.now() / 1000),
      };
      mock.subscriptions.set(created.id, created);
      if (mock.nextCreate.kind === "timeout_after_accept") {
        throw new TypeError("fetch failed");
      }
      return jsonResponse(200, created);
    }

    if (method === "POST" && path.endsWith("/cancel")) {
      const id = decodeURIComponent(
        path.slice("/subscriptions/".length, path.length - "/cancel".length)
      );
      const subscription = mock.subscriptions.get(id);
      if (!subscription) {
        return jsonResponse(404, {
          error: { description: "not found" },
        });
      }
      subscription.status = "cancelled";
      mock.cancelledIds.push(id);
      return jsonResponse(200, subscription);
    }

    return jsonResponse(500, {
      error: { description: `unmocked ${method} ${path}` },
    });
  };

  const {
    claimSubscriptionCheckoutAttempt,
    markCheckoutCreateIssued,
    persistOrRollbackCreatedCheckout,
    markSubscriptionCheckoutFailed,
    markSubscriptionCheckoutUncertain,
    applyRazorpaySubscriptionEvent,
    getOrganizationSubscription,
    confirmCheckoutCreateAllowed,
    reconcileOrganizationBilling,
    cancelOrganizationRazorpaySubscription,
  } = await import("../src/lib/subscription/razorpay-subscription-server.ts");
  const {
    createRazorpaySubscription,
    validateRazorpayCheckoutPlan,
    RazorpayApiError,
  } = await import("../src/lib/payments/razorpay-subscriptions.ts");
  const { isUncertainProviderCreateFailure } = await import(
    "../src/lib/subscription/razorpay-checkout-failure.ts"
  );
  const { POST: webhookPost } = await import(
    "../src/app/api/webhooks/razorpay/route.ts"
  );

  const stamp = `${Date.now()}`;
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const eventIds: string[] = [];

  async function fixture(label: string) {
    const user = await client.query(
      `insert into users (email, clerk_id, first_name, last_name)
       values ($1, $2, 'Life', 'Cycle') returning id`,
      [`lifecycle-${label}-${stamp}@example.test`, `lifecycle_${label}_${stamp}`]
    );
    const userId = user.rows[0].id as string;
    userIds.push(userId);
    const org = await client.query(
      `insert into organizations (name, owner_id) values ($1, $2) returning id`,
      [`Lifecycle ${label} ${stamp}`, userId]
    );
    const organizationId = org.rows[0].id as string;
    orgIds.push(organizationId);
    await client.query(
      `insert into subscriptions (organization_id, plan_id, status)
       values ($1, 'free', 'active')`,
      [organizationId]
    );
    return organizationId;
  }

  async function attemptRow(organizationId: string) {
    const row = await client.query(
      `select id, request_id, status, provider_subscription_id, provider_status
       from subscription_checkout_attempts
       where organization_id = $1`,
      [organizationId]
    );
    return row.rows[0] as
      | {
          id: string;
          request_id: string;
          status: string;
          provider_subscription_id: string | null;
          provider_status: string | null;
        }
      | undefined;
  }

  async function subscriptionRow(organizationId: string) {
    const row = await client.query(
      `select plan_id, status, razorpay_subscription_id, current_period_end
       from subscriptions
       where organization_id = $1`,
      [organizationId]
    );
    return row.rows[0] as {
      plan_id: string;
      status: string;
      razorpay_subscription_id: string | null;
      current_period_end: Date | null;
    };
  }

  async function runCreateWorkflow(organizationId: string, requestId: string) {
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId,
      requestId,
      planId: "starter",
    });
    if (claim.kind !== "claimed") return claim;
    await validateRazorpayCheckoutPlan({
      planId: "starter",
      billingInterval: "monthly",
    });
    const gate = await confirmCheckoutCreateAllowed({
      organizationId,
      planId: "starter",
      billingInterval: "monthly",
    });
    if (gate.kind === "refuse") {
      await markSubscriptionCheckoutFailed(claim.attempt.id);
      return { kind: "refused" as const, attempt: claim.attempt, error: gate.error };
    }
    const issued = await markCheckoutCreateIssued({
      organizationId,
      attemptId: claim.attempt.id,
      requestId,
      expectedExistingRazorpayId: gate.existingRazorpayId,
    });
    if (!issued) return { kind: "not_issued" as const, attempt: claim.attempt };
    try {
      const subscription = await createRazorpaySubscription({
        organizationId,
        planId: "starter",
        billingInterval: "monthly",
        checkoutAttemptId: claim.attempt.id,
        requestId,
        planAlreadyValidated: true,
      });
      await persistOrRollbackCreatedCheckout({
        organizationId,
        attemptId: claim.attempt.id,
        subscription,
      });
      return { kind: "created" as const, attempt: claim.attempt, subscription };
    } catch (error) {
      if (isUncertainProviderCreateFailure(error)) {
        await markSubscriptionCheckoutUncertain(claim.attempt.id);
      } else {
        await markSubscriptionCheckoutFailed(claim.attempt.id);
      }
      return { kind: "failed" as const, attempt: claim.attempt, error };
    }
  }

  function paidSubscription(input: {
    id: string;
    organizationId: string;
    checkoutAttemptId?: string;
    status?: string;
    planId?: string;
    notesPlanId?: string;
    startAt?: number | null;
    currentEnd?: number;
  }): MockSubscription {
    const now = Math.floor(Date.now() / 1000);
    const subscription: MockSubscription = {
      id: input.id,
      plan_id: input.planId ?? starterPlanId,
      status: input.status ?? "active",
      current_start: now - 60,
      current_end: input.currentEnd ?? now + 30 * 24 * 60 * 60,
      ...(input.startAt !== undefined ? { start_at: input.startAt } : {}),
      notes: {
        organizationId: input.organizationId,
        planId: input.notesPlanId ?? "starter",
        ...(input.checkoutAttemptId
          ? { checkoutAttemptId: input.checkoutAttemptId }
          : {}),
      },
      created_at: now,
    };
    mock.subscriptions.set(subscription.id, subscription);
    return subscription;
  }

  function signWebhook(payload: string) {
    return createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET ?? "")
      .update(payload)
      .digest("hex");
  }

  async function deliverWebhook(input: {
    eventId: string;
    subscription: MockSubscription;
    signature?: string;
  }) {
    eventIds.push(input.eventId);
    const payload = JSON.stringify({
      id: input.eventId,
      event: "subscription.charged",
      payload: { subscription: { entity: input.subscription } },
    });
    const signature = input.signature ?? signWebhook(payload);
    const response = await webhookPost(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": signature,
        },
        body: payload,
      })
    );
    const body = await response.text();
    return { response, body, status: response.status };
  }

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
          `delete from billing_receipts where organization_id = any($1::uuid[])`,
          [orgIds]
        );
        await client.query(
          `delete from subscription_checkout_attempts where organization_id = any($1::uuid[])`,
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

  await t.test("A concurrent checkout requests create only one provider subscription", async () => {
    mock.createCount = 0;
    mock.nextCreate = { kind: "ok" };
    const organizationId = await fixture("a");
    const [first, second] = await Promise.all([
      runCreateWorkflow(organizationId, `req-a1-${stamp}`),
      runCreateWorkflow(organizationId, `req-a2-${stamp}`),
    ]);
    const kinds = [first.kind, second.kind].sort();
    assert.equal(mock.createCount, 1);
    assert.equal(kinds.includes("created"), true);
    const attempt = await attemptRow(organizationId);
    assert.ok(attempt?.provider_subscription_id);
  });

  await t.test("B crash after create ownership and before provider POST stays protected", async () => {
    mock.createCount = 0;
    mock.nextCreate = { kind: "ok" };
    const organizationId = await fixture("b");
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId,
      requestId: `req-b1-${stamp}`,
      planId: "starter",
    });
    assert.equal(claim.kind, "claimed");
    await validateRazorpayCheckoutPlan({
      planId: "starter",
      billingInterval: "monthly",
    });
    const issued = await markCheckoutCreateIssued({
      organizationId,
      attemptId: claim.attempt.id,
      requestId: `req-b1-${stamp}`,
    });
    assert.equal(issued, true);
    const stranded = await attemptRow(organizationId);
    assert.equal(stranded?.status, "uncertain");
    assert.equal(stranded?.provider_subscription_id, null);

    const retry = await runCreateWorkflow(organizationId, `req-b2-${stamp}`);
    assert.equal(retry.kind, "conflict");
    assert.equal(mock.createCount, 0);
    const after = await attemptRow(organizationId);
    assert.equal(after?.status, "uncertain");
    assert.equal(after?.provider_subscription_id, null);
  });

  await t.test("C provider accept followed by client timeout cannot create another subscription", async () => {
    mock.createCount = 0;
    mock.nextCreate = { kind: "timeout_after_accept" };
    const organizationId = await fixture("c");
    const first = await runCreateWorkflow(organizationId, `req-c1-${stamp}`);
    assert.equal(first.kind, "failed");
    assert.equal(mock.createCount, 1);
    const uncertain = await attemptRow(organizationId);
    assert.equal(uncertain?.status, "uncertain");

    mock.nextCreate = { kind: "ok" };
    const retry = await runCreateWorkflow(organizationId, `req-c2-${stamp}`);
    assert.equal(mock.createCount, 1);
    assert.notEqual(retry.kind, "created");
    const recovered = await attemptRow(organizationId);
    assert.ok(recovered?.provider_subscription_id);
  });

  await t.test("D persist failure then signed webhook recovers the exact attempt", async () => {
    mock.createCount = 0;
    mock.nextCreate = { kind: "ok" };
    const organizationId = await fixture("d");
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId,
      requestId: `req-d-${stamp}`,
      planId: "starter",
    });
    assert.equal(claim.kind, "claimed");
    await validateRazorpayCheckoutPlan({
      planId: "starter",
      billingInterval: "monthly",
    });
    assert.equal(
      await markCheckoutCreateIssued({
        organizationId,
        attemptId: claim.attempt.id,
        requestId: `req-d-${stamp}`,
      }),
      true
    );
    const created = await createRazorpaySubscription({
      organizationId,
      planId: "starter",
      billingInterval: "monthly",
      checkoutAttemptId: claim.attempt.id,
      requestId: `req-d-${stamp}`,
      planAlreadyValidated: true,
    });
    const live = paidSubscription({
      id: created.id,
      organizationId,
      checkoutAttemptId: claim.attempt.id,
    });
    const before = await attemptRow(organizationId);
    assert.equal(before?.provider_subscription_id, null);

    const delivered = await deliverWebhook({
      eventId: `evt-d-${stamp}`,
      subscription: live,
    });
    assert.equal(delivered.status, 200, delivered.body);
    const afterAttempt = await attemptRow(organizationId);
    assert.equal(afterAttempt, undefined);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, created.id);
    assert.equal(billed.status, "active");
    assert.equal(billed.plan_id, "starter");
  });

  await t.test("E incoming subscription cannot overwrite an active existing subscription", async () => {
    const organizationId = await fixture("e");
    const existing = paidSubscription({
      id: `sub_A_${stamp}`,
      organizationId,
      status: "active",
    });
    await client.query(
      `update subscriptions
       set plan_id = 'starter', status = 'active', razorpay_subscription_id = $2,
           current_period_end = now() + interval '20 days'
       where organization_id = $1`,
      [organizationId, existing.id]
    );
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId,
      requestId: `req-e-${stamp}`,
      planId: "starter",
    });
    const incoming = paidSubscription({
      id: `sub_B_${stamp}`,
      organizationId,
      checkoutAttemptId: claim.attempt.id,
    });
    await client.query(
      `update subscription_checkout_attempts
       set status = 'pending', provider_subscription_id = $2, provider_status = 'active'
       where id = $1`,
      [claim.attempt.id, incoming.id]
    );
    const applied = await applyRazorpaySubscriptionEvent(
      incoming,
      "subscription.charged"
    );
    assert.equal(applied, true);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, existing.id);
    const attempt = await attemptRow(organizationId);
    assert.equal(attempt?.status, "scheduled");
    assert.equal(attempt?.provider_subscription_id, incoming.id);
  });

  await t.test("F concurrent activations serialize and keep one stored subscription id", async () => {
    const organizationId = await fixture("f");
    const existing = paidSubscription({
      id: `sub_FA_${stamp}`,
      organizationId,
      status: "active",
    });
    await client.query(
      `update subscriptions
       set plan_id = 'starter', status = 'active', razorpay_subscription_id = $2,
           current_period_end = now() + interval '20 days'
       where organization_id = $1`,
      [organizationId, existing.id]
    );
    const firstAttempt = await client.query(
      `insert into subscription_checkout_attempts
         (organization_id, request_id, plan_id, status, provider_subscription_id, provider_status)
       values ($1, $2, 'starter', 'pending', $3, 'active')
       returning id`,
      [organizationId, `req-f1-${stamp}`, `sub_FB_${stamp}`]
    );
    const incomingB = paidSubscription({
      id: `sub_FB_${stamp}`,
      organizationId,
      checkoutAttemptId: firstAttempt.rows[0].id,
    });
    const incomingC = paidSubscription({
      id: `sub_FC_${stamp}`,
      organizationId,
      checkoutAttemptId: firstAttempt.rows[0].id,
    });
    await Promise.allSettled([
      applyRazorpaySubscriptionEvent(incomingB, "subscription.charged"),
      applyRazorpaySubscriptionEvent(incomingC, "subscription.charged"),
    ]);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, existing.id);
    assert.notEqual(billed.razorpay_subscription_id, incomingB.id);
    assert.notEqual(billed.razorpay_subscription_id, incomingC.id);
  });

  await t.test("G stale requestId cannot issue a provider create after ownership changes", async () => {
    mock.createCount = 0;
    const organizationId = await fixture("g");
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId,
      requestId: `req-g-old-${stamp}`,
      planId: "starter",
    });
    assert.equal(claim.kind, "claimed");
    await client.query(
      `update subscription_checkout_attempts
       set request_id = $2, updated_at = now()
       where id = $1`,
      [claim.attempt.id, `req-g-new-${stamp}`]
    );
    const issued = await markCheckoutCreateIssued({
      organizationId,
      attemptId: claim.attempt.id,
      requestId: `req-g-old-${stamp}`,
    });
    assert.equal(issued, false);
    assert.equal(mock.createCount, 0);
    const attempt = await attemptRow(organizationId);
    assert.equal(attempt?.request_id, `req-g-new-${stamp}`);
    assert.equal(attempt?.status, "creating");
  });

  await t.test("H historical subscription without checkoutAttemptId is not attached", async () => {
    const organizationId = await fixture("h");
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId,
      requestId: `req-h-${stamp}`,
      planId: "starter",
    });
    const historical = paidSubscription({
      id: `sub_hist_${stamp}`,
      organizationId,
    });
    const applied = await applyRazorpaySubscriptionEvent(
      historical,
      "subscription.charged"
    );
    assert.equal(applied, false);
    const attempt = await attemptRow(organizationId);
    assert.equal(attempt?.id, claim.attempt.id);
    assert.equal(attempt?.provider_subscription_id, null);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, null);
  });

  await t.test("I invalid webhook signature changes no entitlement", async () => {
    const organizationId = await fixture("i");
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId,
      requestId: `req-i-${stamp}`,
      planId: "starter",
    });
    const live = paidSubscription({
      id: `sub_i_${stamp}`,
      organizationId,
      checkoutAttemptId: claim.attempt.id,
    });
    const delivered = await deliverWebhook({
      eventId: `evt-i-${stamp}`,
      subscription: live,
      signature: "00".repeat(32),
    });
    assert.equal(delivered.status, 400, delivered.body);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, null);
    assert.equal(billed.plan_id, "free");
    const attempt = await attemptRow(organizationId);
    assert.equal(attempt?.provider_subscription_id, null);
  });

  await t.test("J duplicate valid webhook delivery is idempotent", async () => {
    const organizationId = await fixture("j");
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId,
      requestId: `req-j-${stamp}`,
      planId: "starter",
    });
    const live = paidSubscription({
      id: `sub_j_${stamp}`,
      organizationId,
      checkoutAttemptId: claim.attempt.id,
    });
    const first = await deliverWebhook({
      eventId: `evt-j-${stamp}`,
      subscription: live,
    });
    const second = await deliverWebhook({
      eventId: `evt-j-${stamp}`,
      subscription: live,
    });
    assert.equal(first.status, 200, first.body);
    assert.equal(second.status, 200, second.body);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, live.id);
    assert.equal(billed.status, "active");
    const events = await client.query(
      `select count(*)::int as count
       from subscription_webhook_events
       where event_id = $1 and processed_at is not null`,
      [`evt-j-${stamp}`]
    );
    assert.equal(events.rows[0].count, 1);
  });

  await t.test("K mismatched organizationId or checkoutAttemptId is rejected", async () => {
    const organizationId = await fixture("k");
    const otherOrganizationId = await fixture("k2");
    const claim = await claimSubscriptionCheckoutAttempt({
      organizationId,
      requestId: `req-k-${stamp}`,
      planId: "starter",
    });
    const mismatchedAttempt = paidSubscription({
      id: `sub_k_attempt_${stamp}`,
      organizationId,
      checkoutAttemptId: "00000000-0000-4000-8000-000000000099",
    });
    const mismatchedOrg = paidSubscription({
      id: `sub_k_org_${stamp}`,
      organizationId: otherOrganizationId,
      checkoutAttemptId: claim.attempt.id,
    });
    assert.equal(
      await applyRazorpaySubscriptionEvent(mismatchedAttempt, "subscription.charged"),
      false
    );
    assert.equal(
      await applyRazorpaySubscriptionEvent(mismatchedOrg, "subscription.charged"),
      false
    );
    const attempt = await attemptRow(organizationId);
    assert.equal(attempt?.provider_subscription_id, null);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, null);
    const other = await subscriptionRow(otherOrganizationId);
    assert.equal(other.razorpay_subscription_id, null);
  });

  await t.test("L provider HTTP errors are classified from structured status", async () => {
    const organizationId = await fixture("l");
    const cases: Array<{
      next: MockState["nextCreate"];
      uncertain: boolean;
    }> = [
      { next: { kind: "timeout" }, uncertain: true },
      { next: { kind: "http", status: 400 }, uncertain: false },
      { next: { kind: "http", status: 401 }, uncertain: false },
      { next: { kind: "http", status: 404 }, uncertain: false },
      { next: { kind: "http", status: 429 }, uncertain: true },
      { next: { kind: "http", status: 500 }, uncertain: true },
    ];
    for (const entry of cases) {
      mock.nextCreate = entry.next;
      let thrown: unknown;
      try {
        await createRazorpaySubscription({
          organizationId,
          planId: "starter",
          billingInterval: "monthly",
          checkoutAttemptId: `attempt-l-${stamp}`,
          requestId: `req-l-${stamp}`,
          planAlreadyValidated: true,
        });
      } catch (error) {
        thrown = error;
      }
      assert.ok(thrown);
      if (entry.next.kind === "http") {
        assert.equal(thrown instanceof RazorpayApiError, true);
        assert.equal((thrown as InstanceType<typeof RazorpayApiError>).status, entry.next.status);
      }
      assert.equal(isUncertainProviderCreateFailure(thrown), entry.uncertain);
    }
    mock.nextCreate = { kind: "ok" };
  });

  await t.test("M first checkout activation blocks a later provider create", async () => {
    mock.createCount = 0;
    mock.nextCreate = { kind: "ok" };
    const organizationId = await fixture("m");
    const first = await runCreateWorkflow(organizationId, `req-m1-${stamp}`);
    assert.equal(first.kind, "created");
    assert.equal(mock.createCount, 1);
    const createdId =
      first.kind === "created" ? first.subscription.id : "";
    const live = paidSubscription({
      id: createdId,
      organizationId,
      checkoutAttemptId: first.kind === "created" ? first.attempt.id : undefined,
    });
    const delivered = await deliverWebhook({
      eventId: `evt-m-${stamp}`,
      subscription: live,
    });
    assert.equal(delivered.status, 200, delivered.body);
    const activated = await subscriptionRow(organizationId);
    assert.equal(activated.razorpay_subscription_id, createdId);
    assert.equal(await attemptRow(organizationId), undefined);

    const second = await runCreateWorkflow(organizationId, `req-m2-${stamp}`);
    assert.notEqual(second.kind, "created");
    assert.equal(mock.createCount, 1);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, createdId);
    assert.equal(billed.plan_id, "starter");
  });

  await t.test("N missed scheduled upgrade webhook is recovered after the old period ends", async () => {
    mock.createCount = 0;
    const organizationId = await fixture("n");
    const oldId = `sub_n_old_${stamp}`;
    const newId = `sub_n_new_${stamp}`;
    const old = paidSubscription({
      id: oldId,
      organizationId,
      status: "active",
    });
    await client.query(
      `update subscriptions
       set plan_id = 'starter', status = 'active', razorpay_subscription_id = $2,
           current_period_end = now() + interval '20 days'
       where organization_id = $1`,
      [organizationId, old.id]
    );
    const inserted = await client.query(
      `insert into subscription_checkout_attempts
         (organization_id, request_id, plan_id, status, provider_subscription_id, provider_status)
       values ($1, $2, 'professional', 'scheduled', $3, 'authenticated')
       returning id`,
      [organizationId, `req-n-${stamp}`, newId]
    );
    const scheduled = paidSubscription({
      id: newId,
      organizationId,
      checkoutAttemptId: inserted.rows[0].id,
      planId: professionalPlanId,
      notesPlanId: "professional",
      status: "active",
      startAt: Math.floor(Date.now() / 1000) + 20 * 24 * 60 * 60,
    });

    await reconcileOrganizationBilling(organizationId);
    let billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, oldId);
    assert.equal(billed.plan_id, "starter");
    assert.equal((await attemptRow(organizationId))?.status, "scheduled");

    old.status = "cancelled";
    scheduled.start_at = Math.floor(Date.now() / 1000) - 60;
    await client.query(
      `update subscriptions
       set status = 'canceled', current_period_end = now() - interval '1 minute'
       where organization_id = $1`,
      [organizationId]
    );
    await reconcileOrganizationBilling(organizationId);
    billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, newId);
    assert.equal(billed.plan_id, "professional");
    assert.equal(billed.status, "active");
    assert.equal(await attemptRow(organizationId), undefined);
    assert.equal(mock.createCount, 0);
  });

  await t.test("O scheduled webhook waits while the old subscription is still open", async () => {
    mock.createCount = 0;
    const organizationId = await fixture("o");
    const oldId = `sub_o_old_${stamp}`;
    const newId = `sub_o_new_${stamp}`;
    const old = paidSubscription({
      id: oldId,
      organizationId,
      status: "active",
    });
    await client.query(
      `update subscriptions
       set plan_id = 'starter', status = 'active', razorpay_subscription_id = $2,
           current_period_end = now() + interval '20 days'
       where organization_id = $1`,
      [organizationId, old.id]
    );
    const inserted = await client.query(
      `insert into subscription_checkout_attempts
         (organization_id, request_id, plan_id, status, provider_subscription_id, provider_status)
       values ($1, $2, 'professional', 'scheduled', $3, 'active')
       returning id`,
      [organizationId, `req-o-${stamp}`, newId]
    );
    const scheduled = paidSubscription({
      id: newId,
      organizationId,
      checkoutAttemptId: inserted.rows[0].id,
      planId: professionalPlanId,
      notesPlanId: "professional",
      status: "active",
      startAt: Math.floor(Date.now() / 1000) - 60,
    });

    const firstWebhook = await deliverWebhook({
      eventId: `evt-o1-${stamp}`,
      subscription: scheduled,
    });
    assert.equal(firstWebhook.status, 200, firstWebhook.body);
    let billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, oldId);
    assert.equal(billed.plan_id, "starter");
    const waiting = await attemptRow(organizationId);
    assert.equal(waiting?.status, "scheduled");
    assert.equal(waiting?.provider_subscription_id, newId);

    old.status = "cancelled";
    const retryWebhook = await deliverWebhook({
      eventId: `evt-o2-${stamp}`,
      subscription: scheduled,
    });
    assert.equal(retryWebhook.status, 200, retryWebhook.body);
    billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, newId);
    assert.equal(billed.plan_id, "professional");
    assert.equal(await attemptRow(organizationId), undefined);
    assert.equal(mock.createCount, 0);
  });

  await t.test("P repeated webhook and reconcile do not duplicate activation or create", async () => {
    mock.createCount = 0;
    const organizationId = await fixture("p");
    const oldId = `sub_p_old_${stamp}`;
    const newId = `sub_p_new_${stamp}`;
    const old = paidSubscription({
      id: oldId,
      organizationId,
      status: "cancelled",
    });
    await client.query(
      `update subscriptions
       set plan_id = 'starter', status = 'canceled', razorpay_subscription_id = $2,
           current_period_end = now() - interval '1 minute'
       where organization_id = $1`,
      [organizationId, old.id]
    );
    const inserted = await client.query(
      `insert into subscription_checkout_attempts
         (organization_id, request_id, plan_id, status, provider_subscription_id, provider_status)
       values ($1, $2, 'professional', 'scheduled', $3, 'active')
       returning id`,
      [organizationId, `req-p-${stamp}`, newId]
    );
    const scheduled = paidSubscription({
      id: newId,
      organizationId,
      checkoutAttemptId: inserted.rows[0].id,
      planId: professionalPlanId,
      notesPlanId: "professional",
      status: "active",
      startAt: Math.floor(Date.now() / 1000) - 60,
    });

    await reconcileOrganizationBilling(organizationId);
    await reconcileOrganizationBilling(organizationId);
    const firstWebhook = await deliverWebhook({
      eventId: `evt-p1-${stamp}`,
      subscription: scheduled,
    });
    assert.equal(firstWebhook.status, 200, firstWebhook.body);
    const retryWebhook = await deliverWebhook({
      eventId: `evt-p1-${stamp}`,
      subscription: scheduled,
    });
    assert.equal(retryWebhook.status, 200, retryWebhook.body);
    const laterWebhook = await deliverWebhook({
      eventId: `evt-p2-${stamp}`,
      subscription: scheduled,
    });
    assert.equal(laterWebhook.status, 200, laterWebhook.body);
    await reconcileOrganizationBilling(organizationId);

    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, newId);
    assert.equal(billed.plan_id, "professional");
    assert.equal(await attemptRow(organizationId), undefined);
    assert.equal(mock.createCount, 0);
    const rows = await client.query(
      `select count(*)::int as count from subscriptions where organization_id = $1`,
      [organizationId]
    );
    assert.equal(rows.rows[0].count, 1);
  });

  await t.test("Q orphan recovery searches the current reused checkout generation", async () => {
    mock.createCount = 0;
    mock.listFrom = [];
    const organizationId = await fixture("q");
    const inserted = await client.query(
      `insert into subscription_checkout_attempts
         (organization_id, request_id, plan_id, status, created_at, updated_at)
       values ($1, $2, 'starter', 'uncertain', now() - interval '2 days', now())
       returning id, created_at, updated_at`,
      [organizationId, `req-q-${stamp}`]
    );
    const attemptId = inserted.rows[0].id as string;
    const createdAt = Math.floor(new Date(inserted.rows[0].created_at).getTime() / 1000);
    const updatedAt = Math.floor(new Date(inserted.rows[0].updated_at).getTime() / 1000);
    const oldSubscription = paidSubscription({
      id: `sub_q_old_${stamp}`,
      organizationId,
      checkoutAttemptId: attemptId,
    });
    oldSubscription.created_at = createdAt;
    const currentSubscription = paidSubscription({
      id: `sub_q_new_${stamp}`,
      organizationId,
      checkoutAttemptId: attemptId,
    });
    currentSubscription.created_at = updatedAt;

    await reconcileOrganizationBilling(organizationId);
    assert.equal(mock.listFrom.length > 0, true);
    assert.equal(mock.listFrom[0] >= updatedAt - 180, true);
    assert.equal(mock.listFrom[0] > createdAt + 3600, true);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, currentSubscription.id);
    assert.notEqual(billed.razorpay_subscription_id, oldSubscription.id);
    assert.equal(mock.createCount, 0);
  });

  await t.test("R cancellation locks, re-reads, and cancels only the current subscription", async () => {
    mock.cancelledIds = [];
    const organizationId = await fixture("r");
    const original = paidSubscription({
      id: `sub_r_old_${stamp}`,
      organizationId,
      status: "active",
    });
    const replacement = paidSubscription({
      id: `sub_r_new_${stamp}`,
      organizationId,
      status: "active",
    });
    await client.query(
      `update subscriptions
       set plan_id = 'starter', status = 'active', razorpay_subscription_id = $2,
           current_period_end = now() + interval '20 days'
       where organization_id = $1`,
      [organizationId, original.id]
    );

    await client.query("select pg_advisory_lock(hashtext($1))", [organizationId]);
    const cancelPromise = cancelOrganizationRazorpaySubscription(organizationId);
    try {
      let waiting = false;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const locks = await client.query(
          `select count(*)::int as count from pg_locks where locktype = 'advisory' and not granted`
        );
        if (locks.rows[0].count > 0) {
          waiting = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.equal(waiting, true);
      await client.query(
        `update subscriptions
         set razorpay_subscription_id = $2, updated_at = now()
         where organization_id = $1`,
        [organizationId, replacement.id]
      );
    } finally {
      await client.query("select pg_advisory_unlock(hashtext($1))", [organizationId]);
    }
    await cancelPromise;
    assert.deepEqual(mock.cancelledIds, [replacement.id]);
    const billed = await subscriptionRow(organizationId);
    assert.equal(billed.razorpay_subscription_id, replacement.id);
  });

  await t.test("S razorpay subscription id unique index is present", async () => {
    const indexes = await client.query(
      `select indexname, indexdef
       from pg_indexes
       where tablename = 'subscriptions'
         and indexname = 'subscriptions_razorpay_subscription_id_unique'`
    );
    assert.equal(indexes.rows.length, 1);
    assert.match(
      String(indexes.rows[0].indexdef),
      /UNIQUE INDEX .*razorpay_subscription_id.*WHERE .*razorpay_subscription_id IS NOT NULL/i
    );
    const first = await fixture("s1");
    const second = await fixture("s2");
    const sharedId = `sub_s_shared_${stamp}`;
    await client.query(
      `update subscriptions set razorpay_subscription_id = $2 where organization_id = $1`,
      [first, sharedId]
    );
    await assert.rejects(
      () =>
        client.query(
          `update subscriptions set razorpay_subscription_id = $2 where organization_id = $1`,
          [second, sharedId]
        ),
      /subscriptions_razorpay_subscription_id_unique|duplicate key/i
    );
  });

  const billed = await getOrganizationSubscription(orgIds[0] ?? "");
  void billed;
});
