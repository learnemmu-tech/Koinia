"use client";

import * as NavigationMenuPrimitive from "@radix-ui/react-navigation-menu";
import { ChevronDown } from "lucide-react";

import { MarketingMegaMenu } from "@/components/marketing/marketing-mega-menu";
import { NavHref } from "@/components/marketing/marketing-nav-href";
import { MARKETING_NAV } from "@/config/marketing";
import { cn } from "@/lib/utils";

export { NavHref } from "@/components/marketing/marketing-nav-href";

const triggerClass =
  "group inline-flex h-9 items-center rounded-full bg-transparent px-3 text-sm font-medium text-foreground/80 transition-colors hover:bg-primary-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-primary-subtle data-[state=open]:text-foreground";

export function MarketingDesktopNav() {
  return (
    <NavigationMenuPrimitive.Root
      delayDuration={120}
      skipDelayDuration={400}
      aria-label="Main"
      className="relative hidden h-full flex-1 justify-center xl:flex"
    >
      <NavigationMenuPrimitive.List className="flex h-full list-none items-center gap-0.5">
        {MARKETING_NAV.map((item) =>
          item.children ? (
            <NavigationMenuPrimitive.Item key={item.label} value={item.label}>
              <NavigationMenuPrimitive.Trigger className={triggerClass}>
                {item.label}
                <ChevronDown
                  className="relative top-px ml-1 size-3.5 transition duration-200 group-data-[state=open]:rotate-180"
                  aria-hidden
                />
              </NavigationMenuPrimitive.Trigger>
              <NavigationMenuPrimitive.Content>
                <MarketingMegaMenu menuLabel={item.label} items={item.children} />
              </NavigationMenuPrimitive.Content>
            </NavigationMenuPrimitive.Item>
          ) : (
            <NavigationMenuPrimitive.Item key={item.label}>
              <NavigationMenuPrimitive.Link asChild>
                <NavHref href={item.href} className={cn(triggerClass, "cursor-pointer")}>
                  {item.label}
                </NavHref>
              </NavigationMenuPrimitive.Link>
            </NavigationMenuPrimitive.Item>
          )
        )}
      </NavigationMenuPrimitive.List>

      {/*
        Viewport stays inside Root (required for hover) and is positioned at the
        bottom of this h-full nav, which matches the header's 4.25rem bar.
      */}
      <div className="pointer-events-none absolute inset-x-0 top-full z-[60] flex justify-center">
        <NavigationMenuPrimitive.Viewport
          className={cn(
            "pointer-events-auto relative w-fit max-w-[calc(100vw-3rem)] overflow-hidden rounded-b-2xl border border-t-0 border-border bg-card text-foreground shadow-[0_24px_48px_-20px_rgba(31,41,55,0.28)]",
            "data-[state=closed]:pointer-events-none"
          )}
        />
      </div>
    </NavigationMenuPrimitive.Root>
  );
}
