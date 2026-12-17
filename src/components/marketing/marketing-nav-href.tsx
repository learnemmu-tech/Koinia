import Link from "next/link";

import { isMarketingPageHref } from "@/config/marketing";

export function NavHref({
  href,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return isMarketingPageHref(href) ? <Link href={href} {...props} /> : <a href={href} {...props} />;
}
