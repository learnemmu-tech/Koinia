import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { publicDonationCampaignPath } from "../src/lib/donations/public-campaign-path.ts";
import {
  donationReferenceCopy,
  publicReceivingMethodLabel,
} from "../src/lib/donations/reference-copy.ts";

test("shared campaign URLs use the public donor page", () => {
  assert.equal(publicDonationCampaignPath("camp-1"), "/give/camp-1");
});

test("public payment methods use donor-facing labels", () => {
  assert.equal(publicReceivingMethodLabel("upi_qr"), "UPI QR Code");
  assert.equal(publicReceivingMethodLabel("bank_transfer"), "Bank Transfer");
  assert.equal(publicReceivingMethodLabel("upi_id"), "UPI ID");
});

test("QR and bank transfer use different reference labels and placeholders", () => {
  const qr = donationReferenceCopy("upi_qr");
  const bank = donationReferenceCopy("bank_transfer");
  assert.equal(qr.label, "UPI Transaction ID / UTR");
  assert.equal(qr.placeholder, "Enter UPI transaction ID or UTR");
  assert.match(qr.instructions, /does not complete the payment/);
  assert.equal(bank.label, "Bank Transaction Reference / UTR");
  assert.equal(bank.placeholder, "Enter bank UTR or transaction reference");
  assert.match(bank.instructions, /does not complete the payment/);
  assert.notEqual(qr.label, bank.label);
  assert.notEqual(qr.placeholder, bank.placeholder);
});

test("share and donate screens keep church-direct copy and public campaign access", () => {
  const share = readFileSync(
    new URL("../src/components/donations/share-campaign-button.tsx", import.meta.url),
    "utf8"
  );
  const form = readFileSync(
    new URL("../src/components/donations/donate-form.tsx", import.meta.url),
    "utf8"
  );
  const page = readFileSync(
    new URL("../src/app/(root)/give/[id]/page.tsx", import.meta.url),
    "utf8"
  );
  assert.match(share, /Share Campaign/);
  assert.match(share, /Copy campaign URL/);
  assert.match(share, /WhatsApp/);
  assert.match(share, /facebook.com\/sharer/);
  assert.match(share, /mailto:/);
  assert.match(share, /navigator.share/);
  assert.match(form, /donationReferenceCopy/);
  assert.match(form, /publicReceivingMethodLabel/);
  assert.match(form, /UPI ID/);
  assert.match(form, /Copy UPI ID|label="UPI ID"/);
  assert.match(form, /Copy account number|label="Account number"/);
  assert.match(form, /Amount to transfer/);
  assert.match(form, /About paying the church directly/);
  assert.match(form, /FaithSouls does not collect or hold donation funds/);
  assert.match(form, /QrCode/);
  assert.match(form, /Landmark/);
  assert.equal(form.includes("method.displayName"), false);
  assert.match(form, /\/api\/donations\/submit/);
  assert.match(form, /\/api\/donations\/payment-details/);
  assert.equal(form.includes("revealToken"), false);
  assert.match(form, /churchDirect/);
  const methodsRoute = readFileSync(
    new URL("../src/app/api/donations/methods/route.ts", import.meta.url),
    "utf8"
  );
  const paymentRoute = readFileSync(
    new URL("../src/app/api/donations/payment-details/route.ts", import.meta.url),
    "utf8"
  );
  const receiving = readFileSync(
    new URL("../src/lib/donations/church-receiving.ts", import.meta.url),
    "utf8"
  );
  assert.equal(methodsRoute.includes("decryptDonationField"), false);
  assert.match(receiving, /accountNumber: maskAccountNumber\(method.accountNumberLast4\)/);
  assert.match(paymentRoute, /publicBankPaymentDetails/);
  assert.equal(paymentRoute.includes("accountNumberCiphertext"), false);
  assert.equal(form.includes("RAZORPAY_DONATIONS_DISABLED_MESSAGE"), true);
  assert.equal(form.includes("/api/donations/checkout"), false);
  assert.match(form, /paysChurchDirectly/);
  assert.match(form, /paymentReference/);
  assert.match(form, /intendedAmount/);
  assert.match(form, /Amount transferred/);
  assert.match(form, /Intended amount/);
  assert.match(page, /getPublicActiveDonationCampaign/);
  assert.match(page, /clientSync=\{false\}/);
});
