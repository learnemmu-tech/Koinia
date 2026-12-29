import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("public donation methods keep church account numbers masked", () => {
  const receiving = readFileSync(
    new URL("../src/lib/donations/church-receiving.ts", import.meta.url),
    "utf8"
  );
  const methodsRoute = readFileSync(
    new URL("../src/app/api/donations/methods/route.ts", import.meta.url),
    "utf8"
  );
  const paymentRoute = readFileSync(
    new URL("../src/app/api/donations/payment-details/route.ts", import.meta.url),
    "utf8"
  );
  const publicCampaign = readFileSync(
    new URL("../src/lib/donations/public-campaign.ts", import.meta.url),
    "utf8"
  );
  const form = readFileSync(
    new URL("../src/components/donations/donate-form.tsx", import.meta.url),
    "utf8"
  );

  assert.match(receiving, /export async function publicCampaignMethods/);
  assert.match(receiving, /accountNumber: maskAccountNumber\(method.accountNumberLast4\)/);
  assert.match(receiving, /export async function publicBankPaymentDetails/);
  assert.match(receiving, /accountNumber: revealChurchAccountNumber\(method\)/);
  assert.match(receiving, /intentionally public/);
  assert.equal(receiving.includes("createBankRevealToken"), false);
  assert.equal(receiving.includes("churchId: campaign.churchId,\n    method: \"bank_transfer\""), false);
  assert.equal(methodsRoute.includes("accountNumberCiphertext"), false);
  assert.equal(methodsRoute.includes("decryptDonationField"), false);
  assert.match(methodsRoute, /Cache-Control/);
  assert.match(methodsRoute, /private, no-store/);
  assert.equal(methodsRoute.includes("bankRevealToken"), false);
  assert.match(paymentRoute, /publicBankPaymentDetails/);
  assert.match(paymentRoute, /rateLimitDonationPaymentDetails/);
  assert.match(paymentRoute, /private, no-store/);
  assert.match(paymentRoute, /intentionally public/);
  assert.equal(paymentRoute.includes("verifyBankRevealToken"), false);
  assert.equal(paymentRoute.includes("accountNumberCiphertext"), false);
  assert.equal(paymentRoute.includes("donorEmail"), false);
  assert.equal(paymentRoute.includes("churchId"), false);
  assert.equal(publicCampaign.includes("accountNumber"), false);
  assert.equal(publicCampaign.includes("ifscCode"), false);
  assert.match(form, /\/api\/donations\/payment-details\?campaignId=/);
  assert.equal(form.includes("revealToken"), false);
});
