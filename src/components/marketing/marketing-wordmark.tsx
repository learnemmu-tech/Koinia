import Link from "next/link";

import { cn } from "@/lib/utils";

/** Temporary text wordmark. Replace with the owner-supplied logo asset when available. */
export function MarketingWordmark({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="FaithSouls home"
      className={cn(
        "rounded-md font-heading text-xl tracking-tight text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className
      )}
    >
      Faith<span className="text-primary">Souls</span>
    </Link>
  );
}
