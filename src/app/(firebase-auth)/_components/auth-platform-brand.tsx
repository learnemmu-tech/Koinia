import Link from "next/link";

import { cn } from "@/lib/utils";

type AuthPlatformBrandProps = {
  className?: string;
  href?: string;
};

/**
 * Text wordmark for Sign In / Sign Up.
 * No approved FaithSouls logo file is available, so the product name is shown as text.
 */
export function AuthPlatformBrand({
  className,
  href = "/",
}: AuthPlatformBrandProps) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center bg-transparent font-heading text-2xl tracking-tight text-[#1C2B3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C0623A]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F1E7]",
        className
      )}
      aria-label="FaithSouls"
    >
      Faith<span className="text-[#C0623A]">Souls</span>
    </Link>
  );
}
