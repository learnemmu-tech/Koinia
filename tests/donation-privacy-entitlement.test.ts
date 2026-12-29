import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { normalizePaymentReference } from "../src/lib/donations/receiving-validation.ts";
import { toPublicDonationCampaign } from "../src/lib/donations/public-campaign-dto.ts";
import { hasActivePaidEntitlement } from "../src/lib/subscription/trial.ts";
import { billingHoldSuspendsAccess } from "../src/lib/subscription/razorpay-refund-policy.ts";

test("payment references normalize without colliding across formatting", () => {
  assert.equal(normalizePaymentReference("  utr 123  "), "UTR123");
  assert.equal(normalizePaymentReference("utr123"), "UTR123");
  assert.equal(normalizePaymentReference("UTR\t123"), "UTR123");
  assert.equal(normalizePaymentReference("utr\n123"), "UTR123");
  assert.equal(normalizePaymentReference(" UTR 123 "), "UTR123");
  assert.equal(normalizePaymentReference("ßeta"), "ßETA");
  assert.equal(normalizePaymentReference(""), "");
  assert.equal(normalizePaymentReference(" \t\n"), "");
});

test("public campaign DTOs omit internal tenant IDs", () => {
  const publicCampaign = toPublicDonationCampaign({
    id: "camp-1",
    churchId: "church-1",
    organizationId: "org-1",
    branchId: "church-1",
    churchDirect: true,
    title: "Building fund",
    description: "Roof",
    targetAmount: 1000,
    currentAmount: 100,
    currency: "INR",
    status: "active",
    createdAt: 1,
    updatedAt: 2,
  });
  assert.equal(publicCampaign.churchId, undefined);
  assert.equal(publicCampaign.organizationId, undefined);
  assert.equal(publicCampaign.branchId, undefined);
  assert.equal(publicCampaign.churchDirect, true);
  const source = readFileSync(
    new URL("../src/lib/donations/public-campaign.ts", import.meta.url),
    "utf8"
  );
  assert.match(source, /mapPublicDonationCampaign/);
  const form = readFileSync(
    new URL("../src/components/donations/donate-form.tsx", import.meta.url),
    "utf8"
  );
  assert.match(form, /churchDirect/);
});

test("past_due keeps paid access only while the current period is open", () => {
  const open = Date.now() + 86_400_000;
  const closed = Date.now() - 1_000;
  const base = {
    planId: "starter" as const,
    trialStart: null,
    trialEnd: null,
    cancelAtPeriodEnd: false,
  };
  assert.equal(
    hasActivePaidEntitlement({ ...base, status: "past_due", currentPeriodEnd: open }),
    true
  );
  assert.equal(
    hasActivePaidEntitlement({ ...base, status: "past_due", currentPeriodEnd: closed }),
    false
  );
  assert.equal(
    hasActivePaidEntitlement({ ...base, status: "active", currentPeriodEnd: closed }),
    false
  );
  assert.equal(
    hasActivePaidEntitlement({ ...base, status: "incomplete", currentPeriodEnd: open }),
    false
  );
});

test("refund and dispute holds take precedence over an open paid period", () => {
  const open = Date.now() + 86_400_000;
  assert.equal(billingHoldSuspendsAccess("refunded"), true);
  assert.equal(billingHoldSuspendsAccess("disputed"), true);
  assert.equal(billingHoldSuspendsAccess("chargeback_lost"), true);
  assert.equal(billingHoldSuspendsAccess("partially_refunded"), false);
  assert.equal(
    hasActivePaidEntitlement({
      planId: "starter",
      status: "incomplete",
      trialStart: null,
      trialEnd: null,
      currentPeriodEnd: open,
      cancelAtPeriodEnd: false,
    }),
    false
  );
  const trial = readFileSync(
    new URL("../src/lib/subscription/trial.ts", import.meta.url),
    "utf8"
  );
  assert.match(trial, /past_due` keeps the already-paid period/);
  assert.match(trial, /incomplete`, including FS-07 refund and chargeback holds/);
});
