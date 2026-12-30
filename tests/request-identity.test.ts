import assert from "node:assert/strict";
import { mock } from "node:test";
import test from "node:test";

let cookieUid: string | null = "user_a";
let cookieFva: [number, number] | null = [1, 1];
let bearerUid: string | null = "user_b";
let bearerFva: [number, number] | null = [1, -1];
let sessionUid: string | null = "user_a";
let sessionFva: [number, number] | null = [1, 1];

mock.module("next/headers", {
  namedExports: {
    cookies: async () => ({
      get: (name: string) =>
        name === "__session" && cookieUid ? { value: `cookie:${cookieUid}` } : undefined,
      getAll: () =>
        cookieUid ? [{ name: "__session", value: `cookie:${cookieUid}` }] : [],
    }),
  },
});

mock.module("@clerk/nextjs/server", {
  namedExports: {
    auth: async () => ({
      userId: sessionUid,
      factorVerificationAge: sessionFva,
      sessionClaims: { fva: sessionFva, sub: sessionUid },
    }),
    verifyToken: async (token: string) => {
      if (token.startsWith("cookie:")) {
        const uid = token.slice("cookie:".length);
        if (!cookieUid || uid !== cookieUid) throw new Error("invalid cookie");
        return { sub: uid, fva: cookieFva };
      }
      if (token.startsWith("bearer:")) {
        const uid = token.slice("bearer:".length);
        if (!bearerUid || uid !== bearerUid) throw new Error("invalid bearer");
        return { sub: uid, fva: bearerFva };
      }
      throw new Error("invalid token");
    },
  },
});

process.env.CLERK_SECRET_KEY = "test-clerk-secret";

const { resolveRequestIdentity, AuthContextConflictError } = await import(
  "../src/lib/auth/request-identity.ts"
);
const { evaluateStepUp } = await import("../src/lib/security/step-up-policy.ts");

test("User A cookie plus User B Bearer is rejected", async () => {
  cookieUid = "user_a";
  bearerUid = "user_b";
  const request = new Request("https://example.test", {
    headers: { Authorization: "Bearer bearer:user_b" },
  });
  await assert.rejects(() => resolveRequestIdentity(request), AuthContextConflictError);
});

test("User B cookie plus User A Bearer is rejected", async () => {
  cookieUid = "user_b";
  bearerUid = "user_a";
  const request = new Request("https://example.test", {
    headers: { Authorization: "Bearer bearer:user_a" },
  });
  await assert.rejects(() => resolveRequestIdentity(request), AuthContextConflictError);
});

test("valid Bearer without MFA assurance does not inherit cookie MFA", async () => {
  cookieUid = "user_b";
  cookieFva = [1, 1];
  bearerUid = "user_b";
  bearerFva = [1, -1];
  const request = new Request("https://example.test", {
    headers: { Authorization: "Bearer bearer:user_b" },
  });
  const identity = await resolveRequestIdentity(request);
  assert.equal(identity?.uid, "user_b");
  assert.equal(identity?.source, "bearer");
  assert.deepEqual(identity?.factorVerificationAge, [1, -1]);
  const decision = evaluateStepUp({
    factorVerificationAge: identity?.factorVerificationAge ?? null,
    policy: "super_admin_mfa",
  });
  assert.equal(decision.ok, false);
});

test("valid cookie session with recent MFA is accepted", async () => {
  cookieUid = "user_a";
  cookieFva = [2, 2];
  const identity = await resolveRequestIdentity(
    new Request("https://example.test")
  );
  assert.equal(identity?.source, "cookie");
  assert.deepEqual(identity?.factorVerificationAge, [2, 2]);
  assert.equal(
    evaluateStepUp({
      factorVerificationAge: identity?.factorVerificationAge ?? null,
      policy: "super_admin_mfa",
    }).ok,
    true
  );
});

test("expired MFA assurance fails closed", () => {
  const expired = evaluateStepUp({
    factorVerificationAge: [1, 15],
    policy: "super_admin_mfa",
  });
  assert.equal(expired.ok, false);
});

test("malformed assurance claims are rejected", async () => {
  cookieUid = "user_a";
  cookieFva = ["nope", 1] as unknown as [number, number];
  const identity = await resolveRequestIdentity(
    new Request("https://example.test")
  );
  assert.equal(identity?.factorVerificationAge, null);
  cookieFva = [1, 1];
});
