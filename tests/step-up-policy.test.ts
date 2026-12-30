import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateStepUp,
  parseFactorVerificationAge,
  readFactorVerificationAge,
} from "../src/lib/security/step-up-policy.ts";

test("missing or invalid step-up state fails closed", () => {
  assert.equal(evaluateStepUp({ factorVerificationAge: null, policy: "admin_sensitive" }).ok, false);
  assert.equal(parseFactorVerificationAge(undefined), null);
  assert.equal(parseFactorVerificationAge([1]), null);
  assert.equal(
    evaluateStepUp({
      factorVerificationAge: null,
      policy: "admin_sensitive",
      clientMfaVerified: true,
    }).ok,
    false
  );
});

test("valid and expired first-factor step-up", () => {
  const valid = evaluateStepUp({
    factorVerificationAge: [3, -1],
    policy: "admin_sensitive",
  });
  assert.equal(valid.ok, true);

  const expired = evaluateStepUp({
    factorVerificationAge: [11, -1],
    policy: "admin_sensitive",
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.reason, "reverification_required");
});

test("client MFA flags cannot satisfy Super Admin MFA", () => {
  const forged = evaluateStepUp({
    factorVerificationAge: [1, -1],
    policy: "super_admin_mfa",
    clientMfaVerified: true,
  });
  assert.equal(forged.ok, false);
  if (!forged.ok) assert.equal(forged.reason, "mfa_required");

  const verified = evaluateStepUp({
    factorVerificationAge: [1, 2],
    policy: "super_admin_mfa",
    clientMfaVerified: false,
  });
  assert.equal(verified.ok, true);
});

test("enrolled second factor must also be recent", () => {
  const staleSecond = evaluateStepUp({
    factorVerificationAge: [1, 15],
    policy: "admin_sensitive",
  });
  assert.equal(staleSecond.ok, false);
  if (!staleSecond.ok) assert.equal(staleSecond.reason, "mfa_reverification_required");
});

test("session claims fva is read from the server token", () => {
  assert.deepEqual(readFactorVerificationAge({ sessionClaims: { fva: [4, -1] } }), [4, -1]);
  assert.equal(readFactorVerificationAge({ sessionClaims: { mfaVerified: true } }), null);
});
