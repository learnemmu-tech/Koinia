import Link from "next/link";

import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

type PublicWordmarkProps = {
  href?: string;
  className?: string;
};

export function PublicWordmark({
  href = "/",
  className,
}: PublicWordmarkProps) {
  return (
    <Link
      href={href}
      aria-label={`${siteConfig.name} home`}
      className={cn(
        "inline-flex min-w-0 items-baseline transition-opacity hover:opacity-80",
        className
      )}
    >
      <span className="font-heading text-[1.05rem] leading-none tracking-tight text-foreground sm:text-[1.125rem]">
        Faith<span className="text-primary">Souls</span>
      </span>
    </Link>
  );
}
