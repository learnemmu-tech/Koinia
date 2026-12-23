import "server-only";

import { evaluateRemoteFetchUrl } from "@/lib/security/remote-fetch-policy";
import {
  isAllowedThumbnailUrl,
  parseExternalVideoUrl,
} from "@/lib/media-url-validation";

const VIMEO_OEMBED_HOSTS = ["vimeo.com"];

/**
 * Returns a provider thumbnail when one is available through a supported method.
 * YouTube uses its public image URL. Vimeo uses the official oEmbed endpoint.
 * Instagram and Facebook do not expose a reliable unauthenticated thumbnail.
 */
export async function fetchShortProviderThumbnail(videoUrl: string): Promise<string | null> {
  const parsed =
    parseExternalVideoUrl(videoUrl, "short") ?? parseExternalVideoUrl(videoUrl, "video");
  if (!parsed) return null;
  if (parsed.thumbnailUrl && isAllowedThumbnailUrl(parsed.thumbnailUrl)) {
    return parsed.thumbnailUrl;
  }
  if (parsed.provider !== "vimeo") return null;

  const oembedUrl = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(parsed.canonicalUrl)}`;
  const decision = evaluateRemoteFetchUrl(oembedUrl, VIMEO_OEMBED_HOSTS);
  if (!decision.ok) return null;

  try {
    const response = await fetch(decision.url, {
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
      headers: { Accept: "application/json" },
    });
    if (response.status >= 300 && response.status < 400) return null;
    if (!response.ok) return null;
    const payload = (await response.json()) as { thumbnail_url?: unknown };
    const thumbnail =
      typeof payload.thumbnail_url === "string" ? payload.thumbnail_url.trim() : "";
    return isAllowedThumbnailUrl(thumbnail) ? thumbnail : null;
  } catch {
    return null;
  }
}
