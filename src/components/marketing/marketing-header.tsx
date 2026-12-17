import { MarketingDesktopNav } from "@/components/marketing/marketing-desktop-nav";
import { MarketingMobileNav } from "@/components/marketing/marketing-mobile-nav";
import { MarketingWordmark } from "@/components/marketing/marketing-wordmark";
import { Button } from "@/components/ui/button";
import { MARKETING_SIGN_IN_URL, MARKETING_START_TRIAL_URL } from "@/config/marketing";

export function MarketingHeader() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 overflow-visible">
      <div className="border-b border-border/70 bg-background">
        <div className="container flex h-[4.25rem] items-center justify-between gap-4">
        <MarketingWordmark />
        <MarketingDesktopNav />
        <div className="flex items-center gap-1.5">
          <a
            href={MARKETING_SIGN_IN_URL}
            className="hidden rounded-md px-3 py-2 text-sm font-medium text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
          >
            Sign in
          </a>
          <Button asChild size="sm" className="hidden rounded-full px-4 sm:inline-flex">
            <a href={MARKETING_START_TRIAL_URL}>Start Free Trial</a>
          </Button>
          <MarketingMobileNav />
        </div>
        </div>
      </div>
    </header>
  );
}
