import { AuthRedirect } from "@/components/auth/auth-redirect";
import { sanitizeCallbackUrl } from "@/lib/callback-url";
import { buildNoIndexMetadata } from "@/lib/seo";

import { FirebaseSignInForm } from "./_components/firebase-signin-form";

export const metadata = buildNoIndexMetadata("Sign In", "Sign in to your FaithSouls account.");

type SignInPageProps = {
  searchParams: Promise<{ callbackUrl?: string }>;
};

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const { callbackUrl } = await searchParams;
  const redirectTo = sanitizeCallbackUrl(callbackUrl);

  return (
    <AuthRedirect callbackUrl={redirectTo}>
      <FirebaseSignInForm callbackUrl={redirectTo} />
    </AuthRedirect>
  );
}
