import assert from "node:assert/strict";
import { createHmac } from "crypto";
import test from "node:test";

import {
  canAdvanceEmailStatus,
  isTerminalEmailStatus,
  mapResendEventToStatus,
} from "../src/lib/email/email-status.ts";
import {
  parseResendWebhookPayload,
  providerErrorForEmailStatus,
  resendWebhookDedupeId,
} from "../src/lib/email/webhook-payload.ts";
import {
  applySenderOverride,
  getEmailIdentity,
  identityForTemplate,
  isTransactionalMandatory,
  resendSenderPayload,
} from "../src/lib/email/identities.ts";
import { sanitizeEmailRecipients } from "../src/lib/email/validate-recipient.ts";
import { verifyResendWebhookSignature } from "../src/lib/email/webhook-signature.ts";

test("sender identities use faithsouls.com and dedicated mailboxes", () => {
  const notifications = getEmailIdentity("notifications");
  const billing = getEmailIdentity("billing");
  assert.equal(notifications.address, "notifications@faithsouls.com");
  assert.equal(
    notifications.formatted,
    "FaithSouls Notifications <notifications@faithsouls.com>"
  );
  assert.equal(billing.address, "billing@faithsouls.com");
  assert.match(billing.formatted, /FaithSouls Billing/);
  assert.equal(identityForTemplate("payment_successful"), "billing");
  assert.equal(identityForTemplate("security_alert"), "security");
  assert.equal(identityForTemplate("privacy_acknowledgment"), "privacy");
  assert.equal(identityForTemplate("contact_inbox"), "contact");
  assert.equal(identityForTemplate("welcome"), "notifications");
  assert.equal(identityForTemplate("admin_notification"), "admin");
  assert.equal(
    resendSenderPayload(notifications).from,
    "FaithSouls Notifications <notifications@faithsouls.com>"
  );
});

test("legacy futureblock.in sender overrides cannot change the Resend payload", () => {
  const identity = getEmailIdentity("notifications");
  const ignored = applySenderOverride(
    identity,
    "FaithConnectHub <notifications@futureblock.in>",
    "faithsouls.com"
  );
  assert.equal(
    resendSenderPayload(ignored).from,
    "FaithSouls Notifications <notifications@faithsouls.com>"
  );
  assert.doesNotMatch(resendSenderPayload(ignored).from, /futureblock\.in/);

  const allowed = applySenderOverride(
    identity,
    "FaithSouls Notifications <notifications@faithsouls.com>",
    "faithsouls.com"
  );
  assert.equal(
    resendSenderPayload(allowed).from,
    "FaithSouls Notifications <notifications@faithsouls.com>"
  );

  const empty = applySenderOverride(identity, undefined, "faithsouls.com");
  assert.equal(
    resendSenderPayload(empty).from,
    "FaithSouls Notifications <notifications@faithsouls.com>"
  );
});

test("mandatory transactional templates are not optional marketing", () => {
  assert.equal(isTransactionalMandatory("security_alert"), true);
  assert.equal(isTransactionalMandatory("payment_successful"), true);
  assert.equal(isTransactionalMandatory("church_invitation"), true);
  assert.equal(isTransactionalMandatory("song_published"), false);
});

test("recipient validation rejects injection and empty values", () => {
  assert.deepEqual(sanitizeEmailRecipients("member@example.com").recipients, [
    "member@example.com",
  ]);
  assert.equal(
    sanitizeEmailRecipients("member@example.com\nbcc:other@example.com").error,
    "Invalid recipient"
  );
  assert.equal(sanitizeEmailRecipients("").error, "No valid recipients");
});

test("email status updates ignore stale out-of-order events", () => {
  assert.equal(canAdvanceEmailStatus("queued", "submitted"), true);
  assert.equal(canAdvanceEmailStatus("submitted", "delayed"), true);
  assert.equal(canAdvanceEmailStatus("submitted", "delivered"), true);
  assert.equal(canAdvanceEmailStatus("delayed", "delivered"), true);
  assert.equal(canAdvanceEmailStatus("delivered", "submitted"), false);
  assert.equal(canAdvanceEmailStatus("delivered", "delayed"), false);
  assert.equal(canAdvanceEmailStatus("delivered", "queued"), false);
  assert.equal(canAdvanceEmailStatus("bounced", "delivered"), false);
  assert.equal(canAdvanceEmailStatus("bounced", "complained"), false);
  assert.equal(canAdvanceEmailStatus("complained", "failed"), false);
  assert.equal(canAdvanceEmailStatus("failed", "submitted"), false);
  assert.equal(canAdvanceEmailStatus("delivered", "complained"), true);
  assert.equal(isTerminalEmailStatus("bounced"), true);
  assert.equal(isTerminalEmailStatus("submitted"), false);
  assert.equal(mapResendEventToStatus("email.sent"), "submitted");
  assert.equal(mapResendEventToStatus("email.delivered"), "delivered");
  assert.equal(mapResendEventToStatus("email.delivery_delayed"), "delayed");
  assert.equal(mapResendEventToStatus("email.bounced"), "bounced");
  assert.equal(mapResendEventToStatus("email.complained"), "complained");
  assert.equal(mapResendEventToStatus("email.failed"), "failed");
  assert.equal(mapResendEventToStatus("email.opened"), null);
});

test("Resend webhook payloads are parsed without treating sent as delivered", () => {
  assert.equal(parseResendWebhookPayload("{not-json"), null);
  assert.equal(parseResendWebhookPayload("{}"), null);
  assert.deepEqual(
    parseResendWebhookPayload(
      JSON.stringify({
        type: "email.delivered",
        created_at: "2026-12-01T07:00:00Z",
        data: { email_id: "msg_abc" },
      })
    ),
    {
      eventType: "email.delivered",
      providerMessageId: "msg_abc",
      createdAt: "2026-12-01T07:00:00Z",
    }
  );

  assert.equal(mapResendEventToStatus("email.sent"), "submitted");
  assert.equal(mapResendEventToStatus("email.opened"), null);
  assert.equal(providerErrorForEmailStatus("submitted"), undefined);
  assert.equal(providerErrorForEmailStatus("bounced"), "Delivery unsuccessful");
  assert.equal(
    providerErrorForEmailStatus("complained"),
    "Recipient marked as spam"
  );

  const svixId = "msg_evt_same";
  assert.equal(
    resendWebhookDedupeId({
      svixId,
      eventType: "email.delivered",
      providerMessageId: "msg_abc",
      createdAt: "2026-12-01T07:00:00Z",
    }),
    svixId
  );
  assert.equal(
    resendWebhookDedupeId({
      svixId,
      eventType: "email.delivered",
      providerMessageId: "msg_abc",
      createdAt: "2026-12-01T07:00:00Z",
    }),
    resendWebhookDedupeId({
      svixId,
      eventType: "email.delivered",
      providerMessageId: "msg_abc",
      createdAt: "2026-12-01T07:00:00Z",
    })
  );
});

test("Resend webhook signatures accept valid Svix HMAC and reject invalid", () => {
  const secretBytes = Buffer.from("webhook-secret-bytes");
  const secret = `whsec_${secretBytes.toString("base64")}`;
  const payload = JSON.stringify({
    type: "email.delivered",
    data: { email_id: "msg_1" },
  });
  const svixId = "msg_event_1";
  const svixTimestamp = String(Math.floor(Date.now() / 1000));
  const expected = createHmac("sha256", secretBytes)
    .update(`${svixId}.${svixTimestamp}.${payload}`)
    .digest("base64");

  assert.equal(
    verifyResendWebhookSignature({
      payload,
      svixId,
      svixTimestamp,
      svixSignature: `v1,${expected}`,
      secret,
    }),
    true
  );
  assert.equal(
    verifyResendWebhookSignature({
      payload,
      svixId,
      svixTimestamp,
      svixSignature: "v1,not-valid",
      secret,
    }),
    false
  );
  assert.equal(
    verifyResendWebhookSignature({
      payload,
      svixId,
      svixTimestamp,
      svixSignature: `v1,${expected}`,
      secret: "",
    }),
    false
  );
  assert.equal(
    verifyResendWebhookSignature({
      payload,
      svixId: null,
      svixTimestamp,
      svixSignature: `v1,${expected}`,
      secret,
    }),
    false
  );
  assert.equal(
    verifyResendWebhookSignature({
      payload,
      svixId,
      svixTimestamp,
      svixSignature: `v1,${expected}`,
      secret,
      now: Number(svixTimestamp) + 6 * 60,
    }),
    false
  );
});
