import assert from "node:assert/strict";
import test from "node:test";

import { evaluateCheckoutClaim } from "../src/lib/subscription/checkout-claim.ts";
import {
  checkoutRecoveryKind,
  customerPendingCheckoutMessage,
  delayedFailureCannotRevokePaidAccess,
  evaluateOrphanCreateRecovery,
  matchOrphanCheckoutSubscriptions,
  razorpayEventLockKeys,
  razorpaySubscriptionLockKeys,
  rollbackCancelDecision,
  runSerializedSubscriptionWork,
  trustedWebhookWrite,
} from "../src/lib/subscription/checkout-recovery.ts";
import { unusedCheckoutCancelDecision } from "../src/lib/subscription/razorpay-checkout-failure.ts";
import { hasActivePaidEntitlement } from "../src/lib/subscription/trial.ts";

const now = Date.parse("2026-12-24T12:00:00.000Z");

function attempt(
  overrides: Partial<Parameters<typeof evaluateCheckoutClaim>[0]["existing"]> = {}
) {
  return {
    requestId: "req-1",
    planId: "starter",
    status: "pending",
    providerSubscriptionId: "sub_open",
    providerStatus: "created",
    updatedAt: new Date(now - 5_000),
    ...overrides,
  };
}

test("authenticated checkout recovery waits and keeps a pending customer state", () => {
  const decision = evaluateCheckoutClaim({
    existing: attempt({ providerStatus: "authenticated" }),
    requestId: "req-retry",
    planId: "starter",
    now,
    provider: { kind: "found", status: "authenticated", hasPaidCharge: false },
  });
  assert.deepEqual(decision, { action: "conflict", reason: "processing" });
  assert.equal(checkoutRecoveryKind({ status: "authenticated" }), "processing");
  assert.match(
    customerPendingCheckoutMessage({ status: "authenticated" }),
    /authorization is still processing/i
  );
  assert.equal(
    unusedCheckoutCancelDecision({
      targetSubscriptionId: "sub_open",
      providerStatus: "authenticated",
    }),
    "skip_in_progress"
  );
});

test("pending checkout recovery waits for Razorpay retries instead of replacing", () => {
  const decision = evaluateCheckoutClaim({
    existing: attempt({ providerStatus: "pending" }),
    requestId: "req-retry",
    planId: "starter",
    now,
    provider: { kind: "found", status: "pending", hasPaidCharge: false },
  });
  assert.deepEqual(decision, { action: "conflict", reason: "processing" });
  assert.equal(checkoutRecoveryKind({ status: "pending" }), "processing");
  assert.match(
    customerPendingCheckoutMessage({ status: "pending" }),
    /retry the charge/i
  );
});

test("a subscription that becomes paid after the browser closes is reconciled", () => {
  assert.deepEqual(
    evaluateCheckoutClaim({
      existing: attempt({ status: "abandoned", providerStatus: "authenticated" }),
      requestId: "req-return",
      planId: "starter",
      now,
      provider: { kind: "found", status: "authenticated", hasPaidCharge: true },
    }),
    { action: "already_active" }
  );
  assert.equal(
    checkoutRecoveryKind({ status: "active", hasPaidCharge: true }),
    "paid"
  );
  assert.equal(
    hasActivePaidEntitlement(
      {
        planId: "starter",
        status: "active",
        currentPeriodEnd: now + 86_400_000,
        cancelAtPeriodEnd: false,
      },
      now
    ),
    true
  );
});

test("terminal provider state after an interrupted checkout allows a new attempt", () => {
  for (const status of ["expired", "cancelled", "failed"]) {
    assert.deepEqual(
      evaluateCheckoutClaim({
        existing: attempt({ providerStatus: status }),
        requestId: "req-retry",
        planId: "starter",
        now,
        provider: { kind: "found", status },
      }),
      { action: "replace" }
    );
    assert.equal(checkoutRecoveryKind({ status }), "terminal");
  }
});

test("Razorpay create success with lost persistence recovers the original subscription by notes", () => {
  const items = [
    {
      id: "sub_original",
      status: "created",
      notes: {
        organizationId: "org-1",
        planId: "starter",
        checkoutAttemptId: "attempt-1",
        requestId: "req-1",
      },
    },
    {
      id: "sub_other",
      status: "created",
      notes: {
        organizationId: "org-2",
        planId: "starter",
        checkoutAttemptId: "attempt-2",
      },
    },
  ];
  const matches = matchOrphanCheckoutSubscriptions({
    attemptId: "attempt-1",
    organizationId: "org-1",
    planId: "starter",
    requestId: "req-1",
    items,
  });
  assert.deepEqual(
    matches.map((item) => item.id),
    ["sub_original"]
  );
  assert.deepEqual(
    evaluateOrphanCreateRecovery({
      search: { kind: "complete", items },
      matches,
      attemptAgeMs: 10_000,
    }),
    { action: "recover", subscriptionId: "sub_original" }
  );
});

test("duplicate create requests during uncertain provider creation do not start another subscription", () => {
  const inFlight = evaluateCheckoutClaim({
    existing: attempt({
      status: "creating",
      providerSubscriptionId: null,
      providerStatus: null,
      updatedAt: new Date(now - 1_000),
    }),
    requestId: "req-2",
    planId: "starter",
    now,
    provider: { kind: "none" },
  });
  assert.deepEqual(inFlight, { action: "conflict", reason: "in_flight" });

  const stale = evaluateCheckoutClaim({
    existing: attempt({
      status: "creating",
      providerSubscriptionId: null,
      providerStatus: null,
      updatedAt: new Date(now - 120_000),
    }),
    requestId: "req-3",
    planId: "starter",
    now,
    provider: { kind: "none" },
  });
  assert.deepEqual(stale, { action: "recover_orphan" });

  assert.deepEqual(
    evaluateOrphanCreateRecovery({
      search: { kind: "failed" },
      matches: [],
      attemptAgeMs: 200_000,
    }),
    { action: "wait", reason: "unverified" }
  );
  assert.deepEqual(
    evaluateOrphanCreateRecovery({
      search: { kind: "complete", items: [] },
      matches: [],
      attemptAgeMs: 30_000,
    }),
    { action: "wait", reason: "settling" }
  );
  assert.deepEqual(
    evaluateOrphanCreateRecovery({
      search: {
        kind: "complete",
        items: [
          { id: "sub_a", status: "created", notes: { checkoutAttemptId: "attempt-1" } },
          { id: "sub_b", status: "created", notes: { checkoutAttemptId: "attempt-1" } },
        ],
      },
      matches: [
        { id: "sub_a", status: "created", notes: { checkoutAttemptId: "attempt-1" } },
        { id: "sub_b", status: "created", notes: { checkoutAttemptId: "attempt-1" } },
      ],
      attemptAgeMs: 200_000,
    }),
    { action: "wait", reason: "ambiguous" }
  );
});

test("two different webhook events for the same subscription run one after another", async () => {
  const locks = new Map<string, Promise<void>>();
  const order: string[] = [];
  let liveStatus = "authenticated";

  const first = runSerializedSubscriptionWork(locks, "sub_shared", async () => {
    order.push("halted-start");
    await new Promise((resolve) => setTimeout(resolve, 20));
    liveStatus = "active";
    order.push("charged-write-active");
  });
  const second = runSerializedSubscriptionWork(locks, "sub_shared", async () => {
    order.push("halted-after-lock");
    const write = trustedWebhookWrite({
      liveStatus,
      hasPaidCharge: true,
      livePaidAccess: liveStatus === "active",
    });
    order.push(`halted-saw-${write.localStatus}`);
  });

  await Promise.all([first, second]);
  assert.deepEqual(order, [
    "halted-start",
    "charged-write-active",
    "halted-after-lock",
    "halted-saw-active",
  ]);
  assert.notDeepEqual(
    razorpayEventLockKeys("evt_charged"),
    razorpayEventLockKeys("evt_halted")
  );
  assert.deepEqual(
    razorpaySubscriptionLockKeys("sub_shared"),
    razorpaySubscriptionLockKeys("sub_shared")
  );
});

test("a stale halted event cannot overwrite a later active provider state", () => {
  const live = trustedWebhookWrite({
    liveStatus: "active",
    hasPaidCharge: true,
    livePaidAccess: true,
  });
  assert.deepEqual(live, { localStatus: "active", grantsPaidAccess: true });
  assert.equal(
    delayedFailureCannotRevokePaidAccess({
      localPaidAccess: true,
      livePaidAccess: true,
      liveStatus: "active",
    }),
    true
  );
  const staleSnapshotWouldHaveWritten = trustedWebhookWrite({
    liveStatus: "halted",
    hasPaidCharge: false,
    livePaidAccess: false,
  });
  assert.equal(staleSnapshotWouldHaveWritten.localStatus, "past_due");
  assert.notEqual(live.localStatus, staleSnapshotWouldHaveWritten.localStatus);
});

test("rollback cancellation skips unknown provider state", () => {
  assert.equal(
    rollbackCancelDecision({
      targetSubscriptionId: "sub_new",
      providerStatus: null,
    }),
    "skip_unverified"
  );
  assert.equal(
    rollbackCancelDecision({
      targetSubscriptionId: "sub_new",
      providerStatus: "",
    }),
    "skip_unverified"
  );
});

test("rollback cancellation skips an authenticated subscription", () => {
  assert.equal(
    rollbackCancelDecision({
      targetSubscriptionId: "sub_auth",
      providerStatus: "authenticated",
    }),
    "skip_in_progress"
  );
  assert.equal(
    rollbackCancelDecision({
      localSubscriptionId: "sub_paid",
      targetSubscriptionId: "sub_paid",
      providerStatus: "active",
    }),
    "skip_linked"
  );
});

test("a genuinely unused created subscription can be cancelled", () => {
  assert.equal(
    rollbackCancelDecision({
      targetSubscriptionId: "sub_unused",
      providerStatus: "created",
    }),
    "cancel"
  );
  assert.equal(
    unusedCheckoutCancelDecision({
      targetSubscriptionId: "sub_unused",
      providerStatus: "created",
    }),
    "cancel"
  );
});
