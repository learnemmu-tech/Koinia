import type { Metadata } from "next";

import { FirebaseWorshipTopItems } from "@/components/search/firebase-worship-top-items-server";
import { buildNoIndexFollowMetadata } from "@/lib/seo";

import { MobileSearch } from "./_components/mobile-search";

export const metadata: Metadata = buildNoIndexFollowMetadata(
  "Search",
  "Search FaithSouls worship songs, sermons, and articles."
);

export default function SearchPage() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 overflow-x-hidden">
      <MobileSearch topSearch={<FirebaseWorshipTopItems />} />
    </div>
  );
}
