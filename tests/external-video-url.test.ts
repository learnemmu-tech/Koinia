import assert from "node:assert/strict";
import { test } from "node:test";

import {
  isAllowedThumbnailUrl,
  isLegacyUploadedShortUrl,
  isSafeEmbedUrl,
  parseExternalVideoUrl,
  resolveShortPlayback,
} from "../src/lib/media-url-validation.ts";

test("parses supported long-form video providers", () => {
  const youtube = parseExternalVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "video");
  assert.equal(youtube?.provider, "youtube");
  assert.equal(youtube?.videoId, "dQw4w9WgXcQ");
  assert.equal(isSafeEmbedUrl(youtube?.embedUrl ?? ""), true);

  const vimeo = parseExternalVideoUrl("https://vimeo.com/123456789", "video");
  assert.equal(vimeo?.provider, "vimeo");
  assert.equal(vimeo?.embedUrl, "https://player.vimeo.com/video/123456789");

  const facebook = parseExternalVideoUrl("https://www.facebook.com/watch/?v=1234567890", "video");
  assert.equal(facebook?.provider, "facebook");
  assert.equal(isSafeEmbedUrl(facebook?.embedUrl ?? ""), true);
});

test("parses supported short and reel URLs", () => {
  const youtubeShort = parseExternalVideoUrl(
    "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    "short"
  );
  assert.equal(youtubeShort?.canonicalUrl, "https://www.youtube.com/shorts/dQw4w9WgXcQ");
  assert.equal(
    youtubeShort?.thumbnailUrl,
    "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
  );

  const reel = parseExternalVideoUrl("https://www.instagram.com/reel/AbC123xyz/", "short");
  assert.equal(reel?.provider, "instagram");
  assert.equal(reel?.embedUrl, "https://www.instagram.com/reel/AbC123xyz/embed");
  assert.equal(reel?.thumbnailUrl, null);

  const facebookReel = parseExternalVideoUrl("https://www.facebook.com/reel/1234567890", "short");
  assert.equal(facebookReel?.provider, "facebook");
  assert.equal(facebookReel?.thumbnailUrl, null);
});

test("rejects unsupported URLs, credentials, and arbitrary iframe sources", () => {
  assert.equal(parseExternalVideoUrl("https://evil.example/video.mp4", "video"), null);
  assert.equal(parseExternalVideoUrl("https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ", "video"), null);
  assert.equal(parseExternalVideoUrl("javascript:alert(1)", "short"), null);
  assert.equal(parseExternalVideoUrl("https://www.instagram.com/p/AbC123xyz/", "short"), null);
  assert.equal(isSafeEmbedUrl("https://evil.example/embed/dQw4w9WgXcQ"), false);
  assert.equal(
    isSafeEmbedUrl("https://www.facebook.com/plugins/video.php?href=https://evil.example/x"),
    false
  );
});

test("keeps uploaded Shorts playable without treating them as external URLs", () => {
  const legacy = "/api/storage/file/shorts/church-1/short-1/video.mp4";
  assert.equal(isLegacyUploadedShortUrl(legacy), true);
  assert.deepEqual(resolveShortPlayback(legacy), {
    kind: "legacy-file",
    embedUrl: null,
    provider: null,
    canonicalUrl: legacy,
  });
});

test("thumbnail URLs stay limited to uploaded files and provider CDNs", () => {
  assert.equal(isAllowedThumbnailUrl("/api/storage/file/shorts/short-1/cover/a.jpg"), true);
  assert.equal(isAllowedThumbnailUrl("https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg"), true);
  assert.equal(isAllowedThumbnailUrl("https://evil.example/thumb.jpg"), false);
});
