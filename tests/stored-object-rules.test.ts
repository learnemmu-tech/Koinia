import assert from "node:assert/strict";
import test from "node:test";

import {
  completionMayWrite,
  deletionMayStart,
  extensionForMime,
  imageExtensionMatches,
  looksLikePdf,
  parseShortObjectKey,
  profileObjectReadAllowed,
  publicFileAllowed,
  sniffObjectSignature,
} from "../src/lib/storage/stored-object-rules.ts";

test("completion writes only a pending upload", () => {
  assert.equal(completionMayWrite("pending"), true);
  assert.equal(completionMayWrite("deleting"), false);
  assert.equal(completionMayWrite("ready"), false);
  assert.equal(completionMayWrite("failed"), false);
});

test("deletion starts from pending, ready, or failed", () => {
  assert.equal(deletionMayStart("pending"), true);
  assert.equal(deletionMayStart("ready"), true);
  assert.equal(deletionMayStart("failed"), true);
  assert.equal(deletionMayStart("deleting"), false);
});

test("public delivery fails closed without metadata and allows published public objects only", () => {
  assert.equal(publicFileAllowed(null), false);
  assert.equal(
    publicFileAllowed({ status: "ready", visibility: "public_read", published: true }),
    true
  );
  assert.equal(
    publicFileAllowed({ status: "ready", visibility: "private", published: false }),
    false
  );
  assert.equal(
    publicFileAllowed({ status: "pending", visibility: "public_read", published: false }),
    false
  );
  assert.equal(
    publicFileAllowed({ status: "ready", visibility: "public_read", published: false }),
    false
  );
});
test("sniffed image signature matches the allowed mime", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const sniffed = sniffObjectSignature(png);
  assert.equal(sniffed?.mimeType, "image/png");
  assert.equal(sniffed?.purpose, "image");
  assert.equal(extensionForMime("image", "image/png"), "png");
  assert.equal(extensionForMime("image", "image/svg+xml"), null);
});

test("short object keys are recognized without granting access by themselves", () => {
  assert.deepEqual(parseShortObjectKey("shorts/church-1/short-1/video.mp4"), {
    shortId: "short-1",
    slot: "video",
  });
  assert.deepEqual(
    parseShortObjectKey("shorts/short-1/cover/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg"),
    { shortId: "short-1", slot: "thumbnail" }
  );
  assert.equal(parseShortObjectKey("songs/song-1/cover.jpg"), null);
});

test("profile photos are public only when they are the current photo", () => {
  const current = "profiles/user_123/avatar/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg";
  const stale = "profiles/user_123/avatar/bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee.jpg";
  assert.equal(
    profileObjectReadAllowed({
      objectKey: current,
      isCurrentProfilePhoto: true,
      viewerUid: null,
    }),
    true
  );
  assert.equal(
    profileObjectReadAllowed({
      objectKey: stale,
      isCurrentProfilePhoto: false,
      viewerUid: null,
    }),
    false
  );
  assert.equal(
    profileObjectReadAllowed({
      objectKey: stale,
      isCurrentProfilePhoto: false,
      viewerUid: "user_123",
    }),
    true
  );
  assert.equal(
    profileObjectReadAllowed({
      objectKey: stale,
      isCurrentProfilePhoto: false,
      viewerUid: "user_999",
    }),
    false
  );
  assert.equal(
    profileObjectReadAllowed({
      objectKey: "songs/song-1/cover.jpg",
      isCurrentProfilePhoto: false,
      viewerUid: null,
    }),
    null
  );
});

test("book uploads require matching signatures and extensions", () => {
  assert.equal(looksLikePdf(Buffer.from("%PDF-1.7")), true);
  assert.equal(looksLikePdf(Buffer.from("not-a-pdf")), false);
  assert.equal(imageExtensionMatches("cover.jpg", "jpg"), true);
  assert.equal(imageExtensionMatches("cover.jpeg", "jpg"), true);
  assert.equal(imageExtensionMatches("cover.png", "jpg"), false);
});
