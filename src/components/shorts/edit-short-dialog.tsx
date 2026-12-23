"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import type { VideoShort } from "@/types/video-short";
import { parseShortCaption, buildShortCaption } from "@/lib/short-caption";
import {
  isLegacyUploadedShortUrl,
  parseExternalVideoUrl,
} from "@/lib/media-url-validation";
import { publishShort } from "@/lib/shorts-client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShortUrlPreview } from "@/components/shorts/short-url-preview";

export function EditShortDialog({
  short,
  open,
  onOpenChange,
  getToken,
  onSaved,
}: {
  short: VideoShort;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  getToken: (forceRefresh?: boolean) => Promise<string | null>;
  onSaved?: () => void;
}) {
  const parsedCaption = parseShortCaption(short.caption, short.category);
  const [videoUrl, setVideoUrl] = useState(short.videoUrl ?? "");
  const [saving, setSaving] = useState(false);
  const legacy = isLegacyUploadedShortUrl(short.videoUrl);

  async function handleSave() {
    const nextUrl = videoUrl.trim();
    if (!legacy || nextUrl !== short.videoUrl) {
      const parsed = parseExternalVideoUrl(nextUrl, "short");
      if (!parsed) {
        toast.error("Enter a supported Short or Reel URL.");
        return;
      }
    }
    const token = await getToken(true);
    if (!token) {
      toast.error("Sign in to edit this Short.");
      return;
    }
    setSaving(true);
    try {
      await publishShort(
        short.id,
        {
          videoUrl: nextUrl,
          caption: buildShortCaption(
            parsedCaption.title,
            parsedCaption.description,
            parsedCaption.topic
          ),
          category: short.category,
          visibility: short.visibility,
          publish: short.moderationStatus === "published",
        },
        token
      );
      toast.success("Short updated.");
      onOpenChange(false);
      onSaved?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update this Short.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Short URL</DialogTitle>
          <DialogDescription>
            {legacy ?
              "This Short still uses an uploaded video file. Leave the current address unchanged to keep that file, or paste a supported external URL to replace it."
            : "Paste a YouTube Short, Instagram Reel, Facebook Reel, or Vimeo URL."}
          </DialogDescription>
        </DialogHeader>
        <div className="mx-auto w-full max-w-[180px]">
          <ShortUrlPreview
            videoUrl={videoUrl}
            title={parsedCaption.title || "Short preview"}
            storedVideoUrl={short.videoUrl}
            storedThumbnailUrl={short.thumbnailUrl}
            getToken={getToken}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="edit-short-url">Video URL</Label>
          <Input
            id="edit-short-url"
            value={videoUrl}
            onChange={(event) => setVideoUrl(event.target.value)}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
