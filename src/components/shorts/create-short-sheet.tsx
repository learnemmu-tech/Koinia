"use client";

import React from "react";
import { Clapperboard, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import {
  SHORT_CATEGORIES,
  type ShortCategory,
  type ShortVisibility,
} from "@/types/video-short";
import { buildShortCaption } from "@/lib/short-caption";
import { parseExternalVideoUrl } from "@/lib/media-url-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ShortUrlPreview } from "@/components/shorts/short-url-preview";
import { createShortDraft, publishShort } from "@/lib/shorts-client";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { useTrialWriteMountGuard } from "@/components/subscription/trial-write-guard";

type CreateShortSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  getToken: (forceRefresh?: boolean) => Promise<string | null>;
  onPublished?: () => void;
  contentScope?: "organization" | "platform_public";
  churchId?: string;
  submitForReview?: boolean;
};

type FieldErrors = {
  title?: string;
  video?: string;
};

const fieldInputClass =
  "h-11 rounded-[10px] border-border bg-muted/30 text-sm shadow-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring/50 focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-0";

const fieldLabelClass = "text-xs font-medium text-muted-foreground";

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/80">
      {children}
    </p>
  );
}

export function CreateShortSheet({
  open,
  onOpenChange,
  getToken,
  onPublished,
  contentScope = "organization",
  churchId = "",
  submitForReview = false,
}: CreateShortSheetProps) {
  const tc = useTranslations("common");
  const ts = useTranslations("shorts");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [topic, setTopic] = React.useState("");
  const [category, setCategory] = React.useState<ShortCategory>("Other");
  const [visibility, setVisibility] = React.useState<ShortVisibility>(
    contentScope === "platform_public" ? "public" : "church"
  );
  const [videoUrl, setVideoUrl] = React.useState("");
  const [posting, setPosting] = React.useState(false);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  useTrialWriteMountGuard(
    { action: "create", resource: "short", contentScope },
    open,
    () => onOpenChange(false)
  );
  const parsed = parseExternalVideoUrl(videoUrl, "short");

  function reset() {
    setTitle("");
    setDescription("");
    setTopic("");
    setCategory("Other");
    setVisibility(contentScope === "platform_public" ? "public" : "church");
    setVideoUrl("");
    setErrors({});
  }

  function validateForm(): FieldErrors {
    const next: FieldErrors = {};
    if (!title.trim()) next.title = "Please enter a title.";
    if (!parsed) {
      next.video =
        "Enter a YouTube Short, Instagram Reel, Facebook Reel, or Vimeo URL.";
    }
    return next;
  }

  async function handleSave(publish: boolean) {
    const nextErrors = validateForm();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.video) toast.error(nextErrors.video);
      return;
    }

    const requireToken = async () => {
      const next = await getToken(true);
      if (!next) {
        throw new Error("Sign in to post a Short.");
      }
      return next;
    };

    const caption = buildShortCaption(title, description, topic || category);

    setPosting(true);
    try {
      const draft = await createShortDraft(
        {
          caption,
          category,
          visibility: contentScope === "platform_public" ? "public" : visibility,
          contentScope,
          churchId: contentScope === "organization" ? churchId : undefined,
        },
        await requireToken()
      );

      const result = await publishShort(
        draft.id,
        {
          videoUrl: parsed!.canonicalUrl,
          caption,
          category,
          visibility,
          publish,
        },
        await requireToken()
      );

      toast.success(
        !publish ? "Short saved as a draft."
        : result.submittedForReview || submitForReview ?
          "Your Short has been submitted for review."
        : "Short published!"
      );
      reset();
      onOpenChange(false);
      onPublished?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save Short.");
    } finally {
      setPosting(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <SheetContent
        side="bottom"
        className={cn(
          "inset-x-auto bottom-0 left-1/2 flex h-auto max-h-[min(92vh,860px)] w-[min(calc(100%-1.5rem),800px)] -translate-x-1/2 flex-col gap-0 overflow-hidden rounded-t-2xl border border-border p-0 shadow-xl",
          "md:bottom-auto md:top-1/2 md:max-h-[min(88vh,820px)] md:-translate-y-1/2 md:rounded-2xl",
          "[&>button.absolute]:hidden"
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border/60 px-5 py-4 sm:px-6">
          <SheetHeader className="space-y-1 text-left">
            <SheetTitle className="text-lg font-semibold tracking-tight sm:text-xl">
              {submitForReview ? "Submit a Short" : "Create a Short"}
            </SheetTitle>
            <SheetDescription className="text-[13px] leading-snug text-muted-foreground">
              {submitForReview
                ? "Paste a Short or Reel URL. Church administrators will review it before it is published."
                : "Paste a YouTube Short, Instagram Reel, Facebook Reel, or Vimeo URL. Video files are not uploaded."}
            </SheetDescription>
          </SheetHeader>
          <button
            type="button"
            aria-label={tc("close")}
            disabled={posting}
            onClick={() => onOpenChange(false)}
            className="app-interactive flex size-9 shrink-0 items-center justify-center rounded-full border border-border/60 bg-muted/30 text-muted-foreground transition-colors hover-hover:hover:bg-muted/60 hover-hover:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 sm:py-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,35%)_minmax(0,65%)] md:gap-8">
            <div className="mx-auto w-full max-w-[250px] md:mx-0 md:max-w-[260px]">
              <div className="relative overflow-hidden rounded-[14px] border border-border/60 bg-muted/15 p-2.5">
                <ShortUrlPreview
                  videoUrl={videoUrl}
                  title={title || "Short preview"}
                  getToken={getToken}
                />
              </div>
              {errors.video ?
                <p className="mt-2 text-center text-xs text-destructive md:text-left">
                  {errors.video}
                </p>
              : null}
            </div>

            <div className="flex min-w-0 flex-col">
              <div className="space-y-[18px]">
                <div className="space-y-3.5">
                  <SectionLabel>Content</SectionLabel>

                  <div className="space-y-1.5">
                    <Label htmlFor="short-video-url" className={fieldLabelClass}>
                      Video URL
                    </Label>
                    <Input
                      id="short-video-url"
                      value={videoUrl}
                      onChange={(event) => {
                        setVideoUrl(event.target.value);
                        if (errors.video) {
                          setErrors((prev) => ({ ...prev, video: undefined }));
                        }
                      }}
                      placeholder="https://www.youtube.com/shorts/…"
                      className={fieldInputClass}
                      aria-invalid={Boolean(errors.video)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="short-title" className={fieldLabelClass}>
                      Title
                    </Label>
                    <Input
                      id="short-title"
                      value={title}
                      onChange={(event) => {
                        setTitle(event.target.value);
                        if (errors.title) {
                          setErrors((prev) => ({ ...prev, title: undefined }));
                        }
                      }}
                      placeholder="Give your Short a title..."
                      maxLength={120}
                      className={fieldInputClass}
                      aria-invalid={Boolean(errors.title)}
                    />
                    {errors.title ?
                      <p className="text-xs text-destructive">{errors.title}</p>
                    : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="short-description" className={fieldLabelClass}>
                      Description
                    </Label>
                    <Textarea
                      id="short-description"
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="Tell people what this Short is about..."
                      maxLength={400}
                      rows={4}
                      className={cn(
                        fieldInputClass,
                        "min-h-[108px] max-h-[120px] resize-none py-2.5 leading-relaxed"
                      )}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className={fieldLabelClass}>Category</Label>
                      <Select
                        value={category}
                        onValueChange={(value) => setCategory(value as ShortCategory)}
                      >
                        <SelectTrigger className={fieldInputClass}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SHORT_CATEGORIES.map((item) => (
                            <SelectItem key={item} value={item}>
                              {item}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="short-topic" className={fieldLabelClass}>
                        Topic
                      </Label>
                      <Input
                        id="short-topic"
                        value={topic}
                        onChange={(event) => setTopic(event.target.value)}
                        placeholder="e.g. Prayer, Faith, Worship"
                        maxLength={80}
                        className={fieldInputClass}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3.5">
                  <SectionLabel>Audience</SectionLabel>
                  <div className="space-y-1.5">
                    <Label htmlFor="short-visibility" className={fieldLabelClass}>
                      Visibility
                    </Label>
                    <Select
                      value={visibility}
                      onValueChange={(value) => setVisibility(value as ShortVisibility)}
                    >
                      <SelectTrigger
                        id="short-visibility"
                        className={cn(fieldInputClass, "w-full")}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="church">Church members</SelectItem>
                        <SelectItem value="public">Public</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={posting}
                  className="h-11 rounded-[10px] px-5 sm:h-10"
                >
                  {tc("cancel")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleSave(false)}
                  disabled={posting || !parsed}
                  className="h-11 rounded-[10px] px-5 sm:h-10"
                >
                  Save draft
                </Button>
                <Button
                  type="button"
                  onClick={() => void handleSave(true)}
                  disabled={posting || !parsed}
                  className="h-11 gap-2 rounded-[10px] px-5 sm:h-10"
                >
                  {posting ?
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Saving…
                    </>
                  : <>
                      <Clapperboard className="size-4" aria-hidden />
                      {submitForReview ? "Submit Short" : ts("create")}
                    </>
                  }
                </Button>
              </div>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
