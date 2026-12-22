import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { SiteJsonLd } from "@/components/seo/json-ld";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteJsonLd />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-foreground focus:shadow-modal"
      >
        Skip to content
      </a>
      <MarketingHeader />
      <div className="flex min-h-screen flex-col overflow-x-clip">
        <main id="main" className="flex-1 pt-[4.25rem]">
          {children}
        </main>
        <MarketingFooter />
      </div>
    </>
  );
}
