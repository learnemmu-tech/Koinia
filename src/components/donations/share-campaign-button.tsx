"use client";

import { useEffect, useState } from "react";
import { Check, Facebook, Link2, Mail, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { publicDonationCampaignPath } from "@/lib/donations/public-campaign-path";
import { cn } from "@/lib/utils";

type ShareCampaignButtonProps = {
  campaignId: string;
  title: string;
  description?: string;
  className?: string;
};

export function ShareCampaignButton({
  campaignId,
  title,
  description,
  className,
}: ShareCampaignButtonProps) {
  const [copied, setCopied] = useState(false);
  const [hasNativeShare, setHasNativeShare] = useState(false);
  const path = publicDonationCampaignPath(campaignId);
  const campaignUrl =
    typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
  const shareText = description?.trim()
    ? `${title}\n${description.trim()}\n\n${campaignUrl}`
    : `${title}\n\n${campaignUrl}`;

  useEffect(() => {
    setHasNativeShare(typeof navigator.share === "function");
  }, []);

  async function copyUrl() {
    await navigator.clipboard.writeText(campaignUrl);
    setCopied(true);
    toast.success("Campaign URL copied");
    setTimeout(() => setCopied(false), 2000);
  }

  async function nativeShare() {
    try {
      await navigator.share({
        title,
        text: description?.trim() || title,
        url: campaignUrl,
      });
    } catch {
      // The visitor cancelled the native share sheet.
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn("h-9 gap-2 rounded-full px-4 text-sm", className)}
        >
          <Share2 className="size-3.5" aria-hidden />
          Share Campaign
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={() => void copyUrl()} className="cursor-pointer gap-2">
          {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
          {copied ? "Copied" : "Copy campaign URL"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank")
          }
          className="cursor-pointer gap-2"
        >
          <MessageCircle className="size-4" />
          WhatsApp
        </DropdownMenuItem>
        {hasNativeShare ? (
          <DropdownMenuItem onClick={() => void nativeShare()} className="cursor-pointer gap-2">
            <Share2 className="size-4" />
            Share on this device
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          onClick={() =>
            window.open(
              `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(campaignUrl)}`,
              "_blank"
            )
          }
          className="cursor-pointer gap-2"
        >
          <Facebook className="size-4" />
          Facebook
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a
            href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(shareText)}`}
            className="cursor-pointer gap-2"
          >
            <Mail className="size-4" />
            Email
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
