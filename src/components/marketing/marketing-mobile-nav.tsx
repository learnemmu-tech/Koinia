"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Menu } from "lucide-react";

import { NavHref } from "@/components/marketing/marketing-nav-href";
import { MARKETING_NAV_ICONS } from "@/components/marketing/marketing-nav-icons";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { MARKETING_NAV, MARKETING_SIGN_IN_URL, MARKETING_START_TRIAL_URL } from "@/config/marketing";

const linkClass =
  "flex min-h-touch items-center rounded-md px-3 py-2.5 text-foreground hover:bg-primary-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function MarketingMobileNav() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="xl:hidden" aria-label="Open menu">
          <Menu aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex w-[min(22rem,100vw)] flex-col overflow-y-auto bg-background">
        <SheetTitle className="font-heading text-lg">
          Faith<span className="text-primary">Souls</span>
        </SheetTitle>
        <SheetDescription className="sr-only">Site navigation</SheetDescription>
        <nav aria-label="Mobile" className="mt-4 flex-1 space-y-2">
          {MARKETING_NAV.map((item) =>
            item.children ? (
              <Collapsible key={item.label} className="rounded-lg border border-transparent">
                <CollapsibleTrigger className="group flex min-h-touch w-full items-center justify-between rounded-md px-3 text-left text-base font-medium text-foreground hover:bg-primary-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-primary-subtle">
                  {item.label}
                  <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="mt-1 space-y-0.5 pb-2">
                    {item.children.map((child) => (
                      <li key={child.href}>
                        <NavHref href={child.href} onClick={close} className={linkClass}>
                          {(() => {
                            const Icon = MARKETING_NAV_ICONS[child.href];
                            return Icon ?
                                <span className="mr-3 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card text-primary">
                                  <Icon className="size-4" strokeWidth={1.75} aria-hidden />
                                </span>
                              : null;
                          })()}
                          <span className="min-w-0">
                            <span className="block text-sm font-medium">{child.label}</span>
                            <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                              {child.description}
                            </span>
                          </span>
                        </NavHref>
                      </li>
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            ) : (
              <Link key={item.label} href={item.href} onClick={close} className={linkClass}>
                <span className="text-base font-medium">{item.label}</span>
              </Link>
            )
          )}
        </nav>
        <div className="mt-6 flex flex-col gap-3 border-t border-border pt-6">
          <Button asChild variant="outline">
            <a href={MARKETING_SIGN_IN_URL}>Sign in</a>
          </Button>
          <Button asChild>
            <a href={MARKETING_START_TRIAL_URL}>Start Free Trial</a>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
