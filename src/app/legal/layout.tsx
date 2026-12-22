import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { LegalCenterChrome } from "@/components/legal/legal-center-chrome";

export const metadata: Metadata = {
  title: { default: "Legal Center", template: "%s · FaithSouls" },
};

export default async function LegalLayout({ children }: { children: React.ReactNode }) {
  // Rendered per request so `returnTo` and page content are present in the server HTML.
  await connection();
  return (
    <div id="top">
      <Suspense fallback={null}>
        <LegalCenterChrome>{children}</LegalCenterChrome>
      </Suspense>
    </div>
  );
}
