"use client";

import React from "react";
import {
  Heart,
  MessageCircle,
  MoreHorizontal,
  Share2,
} from "lucide-react";
import { toast } from "sonner";

import type { VideoShort } from "@/types/video-short";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { deleteShort, reportShort } from "@/lib/shorts-client";
import { EditShortDialog } from "@/components/shorts/edit-short-dialog";

type ShortActionRailProps = {
  short: VideoShort;
  liked: boolean;
  likeCount: number;
  commentCount: number;
  onLike: () => void;
  onComments: () => void;
  canManage: boolean;
  getToken: (forceRefresh?: boolean) => Promise<string | null>;
  onDeleted?: () => void;
  onCoverUpdated?: (thumbnailUrl: string | null) => void;
  variant?: "default" | "overlay";
};

function ActionButton({
  label,
  activeLabel,
  active,
  count,
  onClick,
  children,
  overlay,
}: {
  label: string;
  activeLabel?: string;
  active?: boolean;
  count?: number;
  onClick: () => void;
  children: React.ReactNode;
  overlay?: boolean;
}) {
  const [animating, setAnimating] = React.useState(false);

  function handleClick() {
    setAnimating(true);
    window.setTimeout(() => setAnimating(false), 180);
    onClick();
  }

  return (
    <button
      type="button"
      aria-label={active && activeLabel ? activeLabel : label}
      onClick={handleClick}
      className={cn(
        "app-interactive flex min-h-11 w-11 flex-col items-center justify-start gap-1 rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        overlay
          ? "active:bg-white/10"
          : "hover-hover:hover:bg-muted/40 active:bg-muted/50"
      )}
    >
      <span
        className={cn(
          "flex size-11 items-center justify-center rounded-full transition-transform duration-200",
          animating && "scale-110",
          active && (overlay ? "text-red-400" : "text-primary"),
          overlay && !active && "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]"
        )}
      >
        {children}
      </span>
      {count !== undefined ?
        <span
          className={cn(
            "-mt-0.5 text-[11px] font-semibold leading-none tabular-nums",
            overlay
              ? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]"
              : "text-muted-foreground"
          )}
        >
          {count}
        </span>
      : null}
    </button>
  );
}

export function ShortActionRail({
  short,
  liked,
  likeCount,
  commentCount,
  onLike,
  onComments,
  canManage,
  getToken,
  onDeleted,
  variant = "default",
}: ShortActionRailProps) {
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const overlay = variant === "overlay";
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  async function handleShare() {
    const url = `${window.location.origin}/shorts?short=${short.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "FaithSouls Short", url });
        return;
      } catch {
        // fall through to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error(te("generic"));
    }
  }

  async function handleReport() {
    const token = await getToken();
    if (!token) {
      toast.error("Sign in to report Shorts.");
      return;
    }
    try {
      await reportShort(short.id, "Inappropriate content", token);
      toast.success("Report submitted. Thank you.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Report failed.");
    }
  }

  async function handleDelete() {
    const token = await getToken();
    if (!token) return;
    setBusy(true);
    try {
      await deleteShort(short.id, token);
      toast.success("Short deleted.");
      onDeleted?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  return (
    <>
      <div className="flex flex-col items-center gap-4">
        <ActionButton
          label={tc("like")}
          activeLabel={tc("like")}
          active={liked}
          count={likeCount}
          onClick={onLike}
          overlay={overlay}
        >
          <Heart className={cn("size-6", liked && "fill-current")} />
        </ActionButton>

        <ActionButton
          label={tc("comment")}
          count={commentCount}
          onClick={onComments}
          overlay={overlay}
        >
          <MessageCircle className="size-6" />
        </ActionButton>

        <ActionButton
          label={tc("share")}
          onClick={() => void handleShare()}
          overlay={overlay}
        >
          <Share2 className="size-6" />
        </ActionButton>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={tc("more")}
              className={cn(
                "app-interactive flex size-11 items-center justify-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                overlay
                  ? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] active:bg-white/10"
                  : "hover-hover:hover:bg-muted/40 active:bg-muted/50"
              )}
            >
              <MoreHorizontal className="size-6" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => void handleShare()}>
              {tc("copyLink")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void handleReport()}>
              {tc("report")}
            </DropdownMenuItem>
            {canManage ?
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={busy}
                  onClick={() => setEditOpen(true)}
                >
                  Edit video URL
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete Short
                </DropdownMenuItem>
              </>
            : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <EditShortDialog
        short={short}
        open={editOpen}
        onOpenChange={setEditOpen}
        getToken={getToken}
        onSaved={onDeleted}
      />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this Short?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The video will be removed from your church feed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={() => void handleDelete()}>
              {tc("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
