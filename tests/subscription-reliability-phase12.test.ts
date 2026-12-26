import assert from "node:assert/strict";
import test from "node:test";

import {
  CREATING_IN_FLIGHT_MS,
  evaluateCheckoutClaim,
  evaluateCreateOwnershipReclaim,
  evaluateSubscriptionActivationLink,
} from "../src/lib/subscription/checkout-claim.ts";
import {
  canGrantOrphanCreate,
  correlateTrustedCheckoutAttempt,
  evaluateOrphanCreateRecovery,
} from "../src/lib/subscription/checkout-recovery.ts";
import { isUncertainProviderCreateFailure } from "../src/lib/subscription/razorpay-checkout-failure.ts";
import { hasActivePaidEntitlement } from "../src/lib/subscription/trial.ts";
import { chargeConfirmsPaidAccess } from "../src/lib/subscription/billing-eligibility.ts";

const now = Date.parse("2026-12-24T16:00:00.000Z");

function attempt(
  overrides: Partial<Parameters<typeof evaluateCreateOwnershipReclaim>[0]["existing"]> = {}
) {
  return {
    requestId: "req-1",
    planId: "starter",
    status: "creating",
    providerSubscriptionId: null,
    providerStatus: null,
    updatedAt: new Date(now - CREATING_IN_FLIGHT_MS - 5_000),
    ...overrides,
  };
}

test("two concurrent orphan recoveries grant create ownership to only one request", () => {
  const row = attempt();
  const first = evaluateCreateOwnershipReclaim({ existing: row, now });
  assert.deepEqual(first, { action: "grant" });

  const afterFirstGrant = attempt({
    requestId: "req-a",
    status: "creating",
    updatedAt: new Date(now),
  });
  const second = evaluateCreateOwnershipReclaim({
    existing: afterFirstGrant,
    now: now + 10,
  });
  assert.deepEqual(second, { action: "conflict", reason: "in_flight" });
});

test("both empty orphan searches still cannot produce two create grants", () => {
  const emptySearch = evaluateOrphanCreateRecovery({
    search: { kind: "complete", items: [] },
    matches: [],
    attemptAgeMs: 180_000,
  });
  assert.deepEqual(emptySearch, { action: "create" });

  const owner = evaluateCreateOwnershipReclaim({
    existing: attempt({ requestId: "req-a" }),
    now,
  });
  const challenger = evaluateCreateOwnershipReclaim({
    existing: attempt({
      requestId: "req-a",
      updatedAt: new Date(now),
    }),
    now: now + 25,
  });
  assert.equal(owner.action, "grant");
  assert.equal(challenger.action, "conflict");
});

test("a stale uncertain create does not permit another provider create", () => {
  assert.equal(canGrantOrphanCreate("uncertain", "uncertain"), false);
  assert.deepEqual(
    evaluateCreateOwnershipReclaim({
      existing: attempt({
        status: "uncertain",
        providerStatus: "uncertain",
        updatedAt: new Date(now - 600_000),
      }),
      now,
    }),
    { action: "conflict", reason: "unverified" }
  );
  assert.deepEqual(
    evaluateCheckoutClaim({
      existing: attempt({
        status: "uncertain",
        providerStatus: "uncertain",
        updatedAt: new Date(now - 600_000),
      }),
      requestId: "req-retry",
      planId: "starter",
      now,
      provider: { kind: "none" },
    }),
    { action: "recover_orphan" }
  );
});

test("in-flight creating rows and incomplete searches still wait", () => {
  assert.deepEqual(
    evaluateCheckoutClaim({
      existing: attempt({
        status: "creating",
        updatedAt: new Date(now - 1_000),
      }),
      requestId: "req-2",
      planId: "starter",
      now,
      provider: { kind: "none" },
    }),
    { action: "conflict", reason: "in_flight" }
  );
  assert.deepEqual(
    evaluateOrphanCreateRecovery({
      search: { kind: "incomplete", items: [] },
      matches: [],
      attemptAgeMs: 600_000,
    }),
    { action: "wait", reason: "unverified" }
  );
});

test("activation cannot silently replace an open Razorpay subscription", () => {
  assert.deepEqual(
    evaluateSubscriptionActivationLink({
      existingRazorpayId: "sub_A",
      incomingRazorpayId: "sub_B",
      existingLookup: { kind: "found", status: "active" },
      attemptStatus: "pending",
    }),
    { action: "conflict", reason: "open" }
  );
  assert.deepEqual(
    evaluateSubscriptionActivationLink({
      existingRazorpayId: "sub_A",
      incomingRazorpayId: "sub_B",
      existingLookup: { kind: "found", status: "authenticated" },
      attemptStatus: "pending",
    }),
    { action: "conflict", reason: "open" }
  );
});

test("matching subscription activation stays idempotent", () => {
  assert.deepEqual(
    evaluateSubscriptionActivationLink({
      existingRazorpayId: "sub_A",
      incomingRazorpayId: "sub_A",
      existingLookup: { kind: "found", status: "active" },
      attemptStatus: "pending",
    }),
    { action: "activate" }
  );
});

test("scheduled plan-change activation still refuses an open previous subscription", () => {
  assert.deepEqual(
    evaluateSubscriptionActivationLink({
      existingRazorpayId: "sub_old",
      incomingRazorpayId: "sub_new",
      existingLookup: { kind: "found", status: "active" },
      attemptStatus: "scheduled",
    }),
    { action: "conflict", reason: "open" }
  );
  assert.deepEqual(
    evaluateSubscriptionActivationLink({
      existingRazorpayId: "sub_old",
      incomingRazorpayId: "sub_new",
      existingLookup: { kind: "unreachable" },
      attemptStatus: "scheduled",
    }),
    { action: "conflict", reason: "unverified" }
  );
});

test("a terminal existing subscription may be replaced after trusted lookup", () => {
  assert.deepEqual(
    evaluateSubscriptionActivationLink({
      existingRazorpayId: "sub_A",
      incomingRazorpayId: "sub_B",
      existingLookup: { kind: "found", status: "cancelled" },
      attemptStatus: "pending",
    }),
    { action: "activate" }
  );
});

test("failed checkout recovery matches live notes to the original attempt", () => {
  const matched = correlateTrustedCheckoutAttempt({
    liveSubscriptionId: "sub_paid",
    notes: {
      organizationId: "org-1",
      checkoutAttemptId: "attempt-1",
    },
    attemptByProviderId: null,
    organizationAttempt: {
      id: "attempt-1",
      organizationId: "org-1",
      providerSubscriptionId: null,
    },
  });
  assert.deepEqual(matched, {
    kind: "matched",
    attemptId: "attempt-1",
    organizationId: "org-1",
  });
});

test("paid entitlement still requires trusted live Razorpay confirmation", () => {
  const periodEnd = new Date(now + 86_400_000);
  assert.equal(
    chargeConfirmsPaidAccess({
      status: "authenticated",
      currentEnd: periodEnd,
      hasPaidCharge: false,
      now,
    }),
    false
  );
  assert.equal(
    chargeConfirmsPaidAccess({
      status: "active",
      currentEnd: periodEnd,
      hasPaidCharge: true,
      now,
    }),
    true
  );
  assert.equal(
    hasActivePaidEntitlement(
      {
        planId: "starter",
        status: "incomplete",
        currentPeriodEnd: periodEnd.getTime(),
        cancelAtPeriodEnd: false,
      },
      now
    ),
    false
  );
});

test("webhook correlation rejects a mismatched organization", () => {
  assert.deepEqual(
    correlateTrustedCheckoutAttempt({
      liveSubscriptionId: "sub_paid",
      notes: {
        organizationId: "org-other",
        checkoutAttemptId: "attempt-1",
      },
      attemptByProviderId: null,
      organizationAttempt: {
        id: "attempt-1",
        organizationId: "org-1",
        providerSubscriptionId: null,
      },
    }),
    { kind: "rejected" }
  );
});

test("webhook correlation rejects a mismatched checkoutAttemptId", () => {
  assert.deepEqual(
    correlateTrustedCheckoutAttempt({
      liveSubscriptionId: "sub_paid",
      notes: {
        organizationId: "org-1",
        checkoutAttemptId: "attempt-other",
      },
      attemptByProviderId: null,
      organizationAttempt: {
        id: "attempt-1",
        organizationId: "org-1",
        providerSubscriptionId: null,
      },
    }),
    { kind: "rejected" }
  );
});

test("organization id alone cannot attach a historical subscription", () => {
  assert.deepEqual(
    correlateTrustedCheckoutAttempt({
      liveSubscriptionId: "sub_created",
      notes: { organizationId: "org-1" },
      attemptByProviderId: null,
      organizationAttempt: {
        id: "attempt-1",
        organizationId: "org-1",
        providerSubscriptionId: null,
      },
    }),
    { kind: "none" }
  );
});

test("browser verification cannot attach a subscription without matching correlation", () => {
  assert.deepEqual(
    correlateTrustedCheckoutAttempt({
      liveSubscriptionId: "sub_browser",
      notes: {
        organizationId: "org-1",
        checkoutAttemptId: "attempt-1",
      },
      attemptByProviderId: null,
      organizationAttempt: {
        id: "attempt-1",
        organizationId: "org-2",
        providerSubscriptionId: null,
      },
    }),
    { kind: "rejected" }
  );
  assert.equal(
    correlateTrustedCheckoutAttempt({
      liveSubscriptionId: "sub_browser",
      notes: {},
      attemptByProviderId: null,
      organizationAttempt: {
        id: "attempt-1",
        organizationId: "org-1",
        providerSubscriptionId: null,
      },
    }).kind,
    "none"
  );
});

test("timeouts stay uncertain while definitive create rejections do not", () => {
  assert.equal(
    isUncertainProviderCreateFailure(new TypeError("Failed to fetch Razorpay")),
    true
  );
  assert.equal(
    isUncertainProviderCreateFailure(
      Object.assign(new Error("bad request"), { status: 400 })
    ),
    false
  );
  assert.equal(
    isUncertainProviderCreateFailure(
      Object.assign(new Error("unavailable"), { status: 500 })
    ),
    true
  );
});
