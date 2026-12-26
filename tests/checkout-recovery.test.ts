import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateOrphanCreateRecovery,
  matchOrphanCheckoutSubscriptions,
} from "../src/lib/subscription/checkout-recovery.ts";

test("orphan matching prefers checkoutAttemptId over organization fallback", () => {
  const matches = matchOrphanCheckoutSubscriptions({
    attemptId: "attempt-9",
    organizationId: "org-9",
    planId: "professional",
    requestId: "req-9",
    items: [
      {
        id: "sub_fallback",
        status: "created",
        notes: { organizationId: "org-9", planId: "professional" },
      },
      {
        id: "sub_exact",
        status: "authenticated",
        notes: {
          organizationId: "org-9",
          planId: "professional",
          checkoutAttemptId: "attempt-9",
        },
      },
    ],
  });
  assert.deepEqual(
    matches.map((item) => item.id),
    ["sub_exact"]
  );
});

test("an incomplete Razorpay list never authorizes a second create", () => {
  assert.deepEqual(
    evaluateOrphanCreateRecovery({
      search: { kind: "incomplete", items: [] },
      matches: [],
      attemptAgeMs: 600_000,
    }),
    { action: "wait", reason: "unverified" }
  );
});

test("a complete empty search can create only after the settle window", () => {
  assert.deepEqual(
    evaluateOrphanCreateRecovery({
      search: { kind: "complete", items: [] },
      matches: [],
      attemptAgeMs: 180_000,
    }),
    { action: "create" }
  );
});
