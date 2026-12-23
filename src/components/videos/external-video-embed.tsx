"use client";

import { useState } from "react";

import { useExternalMediaAllowed } from "@/components/cookies/cookie-consent";
import { Button } from "@/components/ui/button";
import { isSafeEmbedUrl } from "@/lib/media-url-validation";
import { cn } from "@/lib/utils";

type ExternalVideoEmbedProps = {
  src: string | null;
  title: string;
  originalUrl: string;
  vertical?: boolean;
  className?: string;
};

export function ExternalVideoEmbed({
  src,
  title,
  originalUrl,
  vertical = false,
  className,
}: ExternalVideoEmbedProps) {
  const allowed = useExternalMediaAllowed();
  const [clicked, setClicked] = useState(false);
  const safeSrc = src && isSafeEmbedUrl(src) ? src : null;

  if (!safeSrc) {
    return (
      <div
        className={cn(
          "flex w-full flex-col items-center justify-center gap-3 bg-black p-4 text-center text-sm text-white",
          vertical ? "aspect-[9/16]" : "aspect-video",
          className
        )}
      >
        <p>This video cannot be embedded here.</p>
        <Button asChild variant="outline" size="sm">
          <a href={originalUrl} target="_blank" rel="noopener noreferrer">
            Open original
          </a>
        </Button>
      </div>
    );
  }

  if (!allowed && !clicked) {
    return (
      <div
        className={cn(
          "flex w-full items-center justify-center bg-black p-4",
          vertical ? "aspect-[9/16]" : "aspect-video",
          className
        )}
      >
        <Button type="button" onClick={() => setClicked(true)}>
          Load external video
        </Button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "w-full bg-black",
        vertical ? "aspect-[9/16]" : "aspect-video",
        className
      )}
    >
      <iframe
        src={safeSrc}
        title={title}
        className="h-full w-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}
