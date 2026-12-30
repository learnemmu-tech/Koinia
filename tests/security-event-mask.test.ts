import assert from "node:assert/strict";
import test from "node:test";

import {
  assertSecurityEventCategory,
  assertSecurityEventSeverity,
  SecurityEventError,
} from "../src/lib/security/event-types.ts";
import {
  maskBankAccount,
  maskUpiId,
  redactSecurityMetadata,
} from "../src/lib/security/mask.ts";
import {
  clientIpFromHeaders,
  correlationIdFromHeaders,
  systemSecurityContext,
} from "../src/lib/security/request-context.ts";

test("security event categories and severities reject unknown values", () => {
  assert.equal(assertSecurityEventCategory("donation"), "donation");
  assert.equal(assertSecurityEventSeverity("critical"), "critical");
  assert.throws(() => assertSecurityEventCategory("payments"), SecurityEventError);
  assert.throws(() => assertSecurityEventSeverity("urgent"), SecurityEventError);
});

test("bank accounts keep only the last four digits", () => {
  assert.equal(maskBankAccount("123456789012"), "•••• 9012");
  const redacted = redactSecurityMetadata({
    accountNumber: "123456789012",
    nested: { bankAccount: "998877665544" },
  });
  assert.equal(redacted.accountNumber, "•••• 9012");
  assert.equal(
    (redacted.nested as { bankAccount: string }).bankAccount,
    "•••• 5544"
  );
  assert.equal(JSON.stringify(redacted).includes("123456789012"), false);
});

test("secrets, tokens, ciphertext and webhook payloads are redacted", () => {
  const redacted = redactSecurityMetadata({
    password: "hunter2",
    razorpaySecret: "rzp_live_secret",
    webhookSecret: "whsec_abc",
    clerkSecret: "sk_test_abc",
    awsSecretAccessKey: "secret",
    accountNumberCiphertext: "cipher-text",
    authorization: "Bearer token",
    nested: {
      sessionToken: "sess_123",
      apiKey: "abc",
    },
  });
  const encoded = JSON.stringify(redacted);
  assert.equal(encoded.includes("hunter2"), false);
  assert.equal(encoded.includes("rzp_live_secret"), false);
  assert.equal(encoded.includes("whsec_abc"), false);
  assert.equal(encoded.includes("cipher-text"), false);
  assert.equal(encoded.includes("sess_123"), false);
  assert.equal(redacted.password, "[redacted]");
});

test("UPI destinations are stored in redacted form", () => {
  assert.equal(maskUpiId("church@okhdfcbank"), "ch***@okhdfcbank");
  const redacted = redactSecurityMetadata({
    upiId: "church@okhdfcbank",
    objectId: "11111111-1111-4111-8111-111111111111",
    sha256: "a".repeat(64),
    mimeType: "image/png",
    sizeBytes: 2048,
  });
  assert.equal(redacted.upiId, "ch***@okhdfcbank");
  assert.equal(redacted.objectId, "11111111-1111-4111-8111-111111111111");
});

test("oversized and unexpected metadata is rejected", () => {
  assert.throws(
    () => redactSecurityMetadata({ blob: "x".repeat(9000) }),
    /too large/
  );
  assert.throws(() => redactSecurityMetadata(["nope"]), /plain object/);
  assert.throws(
    () => redactSecurityMetadata({ when: () => undefined }),
    /unsupported/
  );
});

test("request context ignores body fields and generates a correlation ID", () => {
  const headers = new Headers({
    "x-vercel-forwarded-for": "203.0.113.10, 10.0.0.1",
    "user-agent": "FaithSoulsTest",
  });
  const previousVercel = process.env.VERCEL;
  process.env.VERCEL = "1";
  try {
    assert.equal(clientIpFromHeaders(headers), "203.0.113.10");
  } finally {
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }
  delete process.env.VERCEL;
  assert.equal(clientIpFromHeaders(headers), null);
  if (previousVercel !== undefined) process.env.VERCEL = previousVercel;
  const generated = correlationIdFromHeaders(headers);
  assert.equal(generated.length >= 8, true);
  const system = systemSecurityContext();
  assert.equal(system.clerkId, null);
  assert.equal(system.correlationId.length >= 8, true);
});
