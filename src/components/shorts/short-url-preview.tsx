"use client";

import { useEffect, useState } from "react";
import { Facebook, Instagram, Play, Youtube } from "lucide-react";

import { ExternalVideoEmbed } from "@/components/videos/external-video-embed";
import { parseExternalVideoUrl } from "@/lib/media-url-validation";
import type { ChurchVideoProvider } from "@/types/church-video";
import { cn } from "@/lib/utils";

type ShortUrlPreviewProps = {
  videoUrl: string;
  title?: string;
  storedVideoUrl?: string | null;
  storedThumbnailUrl?: string | null;
  getToken?: (forceRefresh?: boolean) => Promise<string | null>;
  className?: string;
};

const PROVIDER_LABEL: Record<ChurchVideoProvider, string> = {
  youtube: "YouTube",
  vimeo: "Vimeo",
  instagram: "Instagram",
  facebook: "Facebook",
};

export function ShortUrlPreview({
  videoUrl,
  title = "Short preview",
  storedVideoUrl,
  storedThumbnailUrl,
  getToken,
  className,
}: ShortUrlPreviewProps) {
  const parsed = parseExternalVideoUrl(videoUrl, "short");
  const keptStoredThumbnail =
    Boolean(storedThumbnailUrl) && videoUrl.trim() === (storedVideoUrl ?? "").trim();
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(
    keptStoredThumbnail ? storedThumbnailUrl ?? null : parsed?.thumbnailUrl ?? null
  );
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
    if (keptStoredThumbnail) {
      setThumbnailUrl(storedThumbnailUrl ?? null);
      return;
    }
    setThumbnailUrl(parsed?.thumbnailUrl ?? null);
    if (!parsed || parsed.thumbnailUrl) return;

    const controller = new AbortController();
    void (async () => {
      const token = getToken ? await getToken() : null;
      const response = await fetch(
        `/api/shorts/thumbnail?url=${encodeURIComponent(parsed.canonicalUrl)}`,
        {
          signal: controller.signal,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      ).catch(() => null);
      if (!response?.ok) return;
      const payload = (await response.json().catch(() => null)) as {
        thumbnailUrl?: string | null;
      } | null;
      if (payload?.thumbnailUrl) setThumbnailUrl(payload.thumbnailUrl);
    })();

    return () => controller.abort();
  }, [
    parsed?.canonicalUrl,
    parsed?.thumbnailUrl,
    getToken,
    keptStoredThumbnail,
    storedThumbnailUrl,
  ]);

  if (!parsed && !keptStoredThumbnail) {
    return (
      <div
        className={cn(
          "flex aspect-[9/16] flex-col items-center justify-center gap-2 rounded-[12px] border border-dashed border-border/70 bg-muted/20 px-4 text-center",
          className
        )}
      >
        <p className="text-sm font-medium text-foreground">External video preview</p>
        <p className="text-[11px] leading-snug text-muted-foreground">
          Paste a supported Short or Reel URL to preview it.
        </p>
      </div>
    );
  }

  if (playing && parsed?.embedUrl) {
    return (
      <ExternalVideoEmbed
        src={parsed.embedUrl}
        title={title}
        originalUrl={parsed.canonicalUrl}
        vertical
        className={cn("rounded-[12px]", className)}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (parsed?.embedUrl) setPlaying(true);
      }}
      className={cn(
        "group relative block aspect-[9/16] w-full overflow-hidden rounded-[12px] bg-black text-left",
        className
      )}
      aria-label={`Preview ${title}`}
    >
      {thumbnailUrl ?
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbnailUrl}
          alt=""
          className="size-full object-cover"
          onError={() => setThumbnailUrl(null)}
        />
      : parsed ?
        <ProviderFallback provider={parsed.provider} />
      : <div className="flex size-full flex-col items-center justify-center gap-3 bg-gradient-to-b from-zinc-800 to-black px-4 text-center text-white">
          <p className="text-sm font-medium">Uploaded video</p>
          <p className="text-[11px] leading-snug text-white/70">
            This Short still uses its stored cover image.
          </p>
        </div>}
      <span className="absolute inset-0 bg-black/15 transition-colors duration-150 group-hover:bg-black/30" />
      <span className="absolute left-1/2 top-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-md transition-transform duration-150 group-hover:scale-105">
        <Play className="ml-0.5 size-5 fill-current text-foreground" />
      </span>
    </button>
  );
}

function ProviderFallback({ provider }: { provider: ChurchVideoProvider }) {
  const Icon =
    provider === "youtube" ? Youtube
    : provider === "instagram" ? Instagram
    : provider === "facebook" ? Facebook
    : Play;
  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 bg-gradient-to-b from-zinc-800 to-black px-4 text-center text-white">
      <span className="flex size-12 items-center justify-center rounded-full bg-white/10">
        <Icon className="size-6" aria-hidden />
      </span>
      <p className="text-sm font-medium">{PROVIDER_LABEL[provider]}</p>
      <p className="text-[11px] leading-snug text-white/70">
        A preview image is not available from this provider.
      </p>
    </div>
  );
}
