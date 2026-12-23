import { ChurchOnboardingForm } from "@/components/onboarding/church-onboarding-form";
import { redirectIfOnboardingComplete } from "@/lib/auth/require-onboarding-complete-server";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Set up your church",
  "Complete FaithSouls onboarding for your ministry."
);

export default async function OnboardingPage() {
  await redirectIfOnboardingComplete();
  return <ChurchOnboardingForm />;
}
