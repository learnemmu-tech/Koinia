import type { Metadata } from "next";
import { currentUser } from "@clerk/nextjs/server";
import { headers } from "next/headers";

import { OnboardingFrame } from "@/components/onboarding/onboarding-frame";
import { captureSignupIp } from "@/lib/audit/signup-ip";
import { upsertAppUserFromClerk } from "@/lib/postgres/upsert-app-user";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = buildNoIndexMetadata(
  "Onboarding",
  "Set up your FaithSouls church workspace."
);

export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const clerkUser = await currentUser();
  if (clerkUser) {
    const email = clerkUser.primaryEmailAddress?.emailAddress?.trim() ?? "";
    if (email) {
      const syncResult = await upsertAppUserFromClerk({
        clerkId: clerkUser.id,
        email,
        firstName: clerkUser.firstName ?? "",
        lastName: clerkUser.lastName ?? "",
        emailVerified:
          clerkUser.primaryEmailAddress?.verification?.status === "verified",
      }).catch(() => undefined);
      if (syncResult) {
        await captureSignupIp({
          user: { id: syncResult.id, clerkId: syncResult.clerkId },
          created: syncResult.created,
          headers: await headers(),
        });
      }
    }
  }

  return <OnboardingFrame>{children}</OnboardingFrame>;
}
