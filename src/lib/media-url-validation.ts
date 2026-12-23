import type { ChurchVideoProvider } from "@/types/church-video";

const YOUTUBE_URL_PATTERN =
  /^(https?:\/\/)?(www\.)?(youtube\.com\/watch\?v=|youtube\.com\/embed\/|youtube\.com\/shorts\/|youtu\.be\/)[\w-]+/i;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const FACEBOOK_HOSTS = new Set([
  "facebook.com",
  "www.facebook.com",
  "m.facebook.com",
  "web.facebook.com",
  "fb.watch",
  "www.fb.watch",
]);

const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "instagr.am", "www.instagr.am"]);

const ALLOWED_THUMBNAIL_HOSTS = new Set([
  "img.youtube.com",
  "i.ytimg.com",
  "i.vimeocdn.com",
]);

export type ExternalVideoPurpose = "video" | "short";

export type ParsedExternalVideoUrl = {
  provider: ChurchVideoProvider;
  videoId: string;
  canonicalUrl: string;
  embedUrl: string | null;
  thumbnailUrl: string | null;
  embeddable: boolean;
};

export function isValidYouTubeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (!YOUTUBE_URL_PATTERN.test(trimmed)) return false;
  return getYouTubeVideoId(trimmed) !== null;
}

export function getYouTubeVideoId(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  const match = trimmed.match(
    /(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/
  );
  return match?.[1] ?? null;
}

export function getYouTubeWatchUrl(url: string): string | null {
  if (!isValidYouTubeUrl(url)) return null;
  const id = getYouTubeVideoId(url);
  return id ? `https://www.youtube.com/watch?v=${id}` : null;
}

export function getYouTubeEmbedUrl(
  url: string,
  options?: { autoplay?: boolean }
): string | null {
  const id = getYouTubeVideoId(url);
  if (!id) return null;
  const query = options?.autoplay ? "?autoplay=1&rel=0" : "?rel=0";
  return `https://www.youtube-nocookie.com/embed/${id}${query}`;
}

export function getYouTubeThumbnailUrl(url: string): string | null {
  const id = getYouTubeVideoId(url);
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
}

export function getVimeoVideoId(url: string): string | null {
  const parsed = parseHttpsUrl(url);
  if (!parsed) return null;
  const host = stripWww(parsed.hostname);
  if (host === "player.vimeo.com") {
    const match = parsed.pathname.match(/^\/video\/(\d+)/);
    return match?.[1] ?? null;
  }
  if (host === "vimeo.com") {
    const match = parsed.pathname.match(/^\/(\d+)/);
    return match?.[1] ?? null;
  }
  return null;
}

export function getVimeoEmbedUrl(url: string): string | null {
  const id = getVimeoVideoId(url);
  return id ? `https://player.vimeo.com/video/${id}` : null;
}

export function getInstagramPermalink(url: string): string | null {
  const parsed = parseExternalVideoUrl(url, "video");
  return parsed?.provider === "instagram" ? parsed.canonicalUrl : null;
}

export type ParsedChurchVideoUrl = ParsedExternalVideoUrl;

export function parseChurchVideoUrl(url: string): ParsedChurchVideoUrl | null {
  return parseExternalVideoUrl(url, "video");
}

function stripWww(host: string): string {
  return host.replace(/^www\./, "").toLowerCase();
}

function parseHttpsUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    parsed.protocol = "https:";
    return parsed;
  } catch {
    return null;
  }
}

function youtubeIdFromUrl(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host) && !YOUTUBE_HOSTS.has(stripWww(host))) return null;
  if (stripWww(host) === "youtu.be") {
    const id = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  }
  const fromQuery = parsed.searchParams.get("v");
  if (fromQuery && /^[A-Za-z0-9_-]{11}$/.test(fromQuery)) return fromQuery;
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (
    (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") &&
    parts[1] &&
    /^[A-Za-z0-9_-]{11}$/.test(parts[1])
  ) {
    return parts[1];
  }
  return null;
}

function instagramIdFromUrl(parsed: URL): { id: string; kind: "p" | "reel" | "tv" } | null {
  if (!INSTAGRAM_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  const match = parsed.pathname.match(/^\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (!match?.[1] || !match[2]) return null;
  const kind = match[1].toLowerCase() === "reels" ? "reel" : (match[1].toLowerCase() as "p" | "reel" | "tv");
  return { id: match[2], kind };
}

function facebookVideoFromUrl(parsed: URL): { id: string; canonicalUrl: string; reel: boolean } | null {
  const host = parsed.hostname.toLowerCase();
  if (!FACEBOOK_HOSTS.has(host)) return null;
  if (stripWww(host) === "fb.watch") {
    const code = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    if (!/^[A-Za-z0-9_-]+$/.test(code)) return null;
    return {
      id: code,
      canonicalUrl: `https://fb.watch/${code}`,
      reel: false,
    };
  }
  const reel = parsed.pathname.match(/^\/reel\/([A-Za-z0-9._-]+)/i);
  if (reel?.[1]) {
    return {
      id: reel[1],
      canonicalUrl: `https://www.facebook.com/reel/${reel[1]}`,
      reel: true,
    };
  }
  const watchId = parsed.searchParams.get("v");
  if (parsed.pathname.startsWith("/watch") && watchId && /^[0-9]+$/.test(watchId)) {
    return {
      id: watchId,
      canonicalUrl: `https://www.facebook.com/watch/?v=${watchId}`,
      reel: false,
    };
  }
  const videoPath = parsed.pathname.match(/\/videos\/(?:[^/]+\/)?([0-9]+)/i);
  if (videoPath?.[1]) {
    return {
      id: videoPath[1],
      canonicalUrl: `https://www.facebook.com/watch/?v=${videoPath[1]}`,
      reel: false,
    };
  }
  return null;
}

export function parseExternalVideoUrl(
  url: string,
  purpose: ExternalVideoPurpose
): ParsedExternalVideoUrl | null {
  const parsed = parseHttpsUrl(url);
  if (!parsed) return null;

  const youtubeId = youtubeIdFromUrl(parsed);
  if (youtubeId) {
    const shortsPath = parsed.pathname.includes("/shorts/");
    return {
      provider: "youtube",
      videoId: youtubeId,
      canonicalUrl:
        purpose === "short" || shortsPath ?
          `https://www.youtube.com/shorts/${youtubeId}`
        : `https://www.youtube.com/watch?v=${youtubeId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0&playsinline=1`,
      thumbnailUrl: `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`,
      embeddable: true,
    };
  }

  const vimeoId = getVimeoVideoId(parsed.toString());
  if (vimeoId) {
    return {
      provider: "vimeo",
      videoId: vimeoId,
      canonicalUrl: `https://vimeo.com/${vimeoId}`,
      embedUrl: `https://player.vimeo.com/video/${vimeoId}`,
      thumbnailUrl: null,
      embeddable: true,
    };
  }

  const instagram = instagramIdFromUrl(parsed);
  if (instagram) {
    if (purpose === "short" && instagram.kind === "p") {
      return null;
    }
    const pathKind = instagram.kind === "reel" ? "reel" : instagram.kind;
    return {
      provider: "instagram",
      videoId: instagram.id,
      canonicalUrl: `https://www.instagram.com/${pathKind}/${instagram.id}/`,
      embedUrl: `https://www.instagram.com/${pathKind}/${instagram.id}/embed`,
      thumbnailUrl: null,
      embeddable: true,
    };
  }

  const facebook = facebookVideoFromUrl(parsed);
  if (facebook) {
    if (purpose === "short" && !facebook.reel && stripWww(parsed.hostname) !== "fb.watch") {
      return null;
    }
    return {
      provider: "facebook",
      videoId: facebook.id,
      canonicalUrl: facebook.canonicalUrl,
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(facebook.canonicalUrl)}&show_text=false`,
      thumbnailUrl: null,
      embeddable: true,
    };
  }

  return null;
}

export function isLegacyUploadedShortUrl(url: string | null | undefined): boolean {
  const trimmed = url?.trim() ?? "";
  if (!trimmed) return false;
  if (trimmed.startsWith("/api/storage/file/shorts/")) return true;
  try {
    const parsed = new URL(trimmed, "https://www.faithsouls.com");
    return parsed.pathname.startsWith("/api/storage/file/shorts/");
  } catch {
    return false;
  }
}

export function isSafeEmbedUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "www.youtube.com" || host === "www.youtube-nocookie.com") {
      return /^\/embed\/[A-Za-z0-9_-]{11}$/.test(parsed.pathname);
    }
    if (host === "player.vimeo.com") {
      return /^\/video\/\d+$/.test(parsed.pathname);
    }
    if (host === "www.instagram.com") {
      return /^\/(p|reel|tv)\/[A-Za-z0-9_-]+\/embed\/?$/.test(parsed.pathname);
    }
    if (host === "www.facebook.com") {
      if (parsed.pathname !== "/plugins/video.php") return false;
      const href = parsed.searchParams.get("href");
      if (!href) return false;
      try {
        const target = new URL(href);
        return (
          target.protocol === "https:" &&
          FACEBOOK_HOSTS.has(target.hostname.toLowerCase())
        );
      } catch {
        return false;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function isAllowedThumbnailUrl(url: string | null | undefined): boolean {
  const trimmed = url?.trim() ?? "";
  if (!trimmed) return true;
  if (trimmed.startsWith("/api/storage/file/")) {
    return !trimmed.includes("..");
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_THUMBNAIL_HOSTS.has(host) || host.endsWith(".ytimg.com");
  } catch {
    return false;
  }
}

export function resolveShortPlayback(videoUrl: string | null | undefined): {
  kind: "legacy-file" | "external" | "unsupported";
  embedUrl: string | null;
  provider: ChurchVideoProvider | null;
  canonicalUrl: string | null;
} {
  const trimmed = videoUrl?.trim() ?? "";
  if (!trimmed) {
    return { kind: "unsupported", embedUrl: null, provider: null, canonicalUrl: null };
  }
  if (isLegacyUploadedShortUrl(trimmed)) {
    return { kind: "legacy-file", embedUrl: null, provider: null, canonicalUrl: trimmed };
  }
  const parsed = parseExternalVideoUrl(trimmed, "short") ?? parseExternalVideoUrl(trimmed, "video");
  if (!parsed) {
    return { kind: "unsupported", embedUrl: null, provider: null, canonicalUrl: trimmed };
  }
  return {
    kind: "external",
    embedUrl: parsed.embedUrl,
    provider: parsed.provider,
    canonicalUrl: parsed.canonicalUrl,
  };
}

export function isValidAudioUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;

  if (trimmed.startsWith("/")) return true;

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
