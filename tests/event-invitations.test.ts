import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..");
const src = (file: string) => readFileSync(join(root, "src", file), "utf8");
const sql = readFileSync(join(root, "drizzle/0037_event_invitations.sql"), "utf8");

test("event invitations use a unique event + receiving church constraint", () => {
  assert.match(sql, /event_invitations_event_receiving_unique/);
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS "event_invitations_event_receiving_unique"/);
  assert.match(sql, /"status" "event_invitation_status" DEFAULT 'pending'/);
  assert.match(sql, /REFERENCES "public"."events"/);
});

test("invitation decisions require receiving-church administrators", () => {
  const service = src("lib/postgres/event-invitations.ts");
  assert.match(service, /userCanManageChurch/);
  assert.match(service, /invite\.receivingChurchId/);
  assert.match(service, /eq\(eventInvitations\.status, "pending"\)/);
  assert.match(service, /onConflictDoNothing/);
  assert.doesNotMatch(service, /userCanManageChurch\([\s\S]*invite\.invitingChurchId/);
});

test("published event lists include accepted invitations without duplicating owner rows", () => {
  const features = src("lib/postgres/features.ts");
  assert.match(features, /ei\.status = 'accepted'/);
  assert.match(features, /publishedOnly && query\.kind === "tenant"/);
  assert.match(features, /inviteOtherChurches: Boolean\(input\.inviteOtherChurches\)/);
});

test("event detail cache allows accepted churches and hides unpublished invites", () => {
  const cached = src("lib/cached-event-data.ts");
  assert.match(cached, /churchHasAcceptedEventInvitation/);
  assert.match(cached, /event\.status !== "published"/);
});

test("event invitation notifications open the Content Management Events tab", () => {
  const dest = src("lib/notifications/notification-destination.ts");
  assert.match(dest, /case "event_invitation"/);
  assert.match(
    dest,
    /\/dashboard\/content\?tab=events&invitation=\$\{encodeURIComponent\(id\)\}/
  );
});

test("event creation form exposes local vs invite visibility without a new sidebar", () => {
  const modal = src("components/admin/add-event-modal.tsx");
  const page = src("components/admin/pages/admin-events-page.tsx");
  assert.match(modal, /inviteOtherChurches/);
  assert.match(modal, /visibilityInvite/);
  assert.match(page, /EventInvitationsPanel/);
  assert.match(page, /embedded/);
});

test("user-facing product copy in event invitations uses FaithSouls", () => {
  const files = [
    src("lib/postgres/event-invitations.ts"),
    src("components/admin/add-event-modal.tsx"),
    readFileSync(join(root, "messages/en.json"), "utf8"),
  ];
  for (const file of files) {
    assert.equal(file.includes("FaithConnectHub"), false);
  }
});
