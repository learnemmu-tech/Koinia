import "server-only";

import { cache } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import {
  ACCESS_DENIED_PATH,
  SUPER_ADMIN_BASE,
} from "@/lib/auth/auth-paths";
import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import {
  getAppUserByClerkId,
  type AppUserRow,
} from "@/lib/postgres/app-user";
import {
  readRequestFactorVerificationAge,
  requireServerStepUp,
} from "@/lib/security/step-up";

/**
 * Server-only SuperAdmin gate. PostgreSQL `users.platform_role` is the
 * source of truth — never email or client-supplied roles.
 */
export const requirePlatformSuperAdmin = cache(async (): Promise<AppUserRow> => {
  const { userId } = await auth();
  if (!userId) {
    redirect(
      `/signin?callbackUrl=${encodeURIComponent(SUPER_ADMIN_BASE)}`
    );
  }

  const appUser = await getAppUserByClerkId(userId);
  if (!appUser || !isPlatformSuperAdmin(appUser.platformRole)) {
    redirect(ACCESS_DENIED_PATH);
  }

  return appUser;
});

/**
 * Super Admin mutation gate: PostgreSQL platform_role plus recent
 * second-factor verification. Reads stay on requirePlatformSuperAdmin().
 */
export async function requirePlatformSuperAdminMutation(
  operation: string
): Promise<AppUserRow> {
  const admin = await requirePlatformSuperAdmin();
  await requireServerStepUp({
    clerkId: admin.clerkId ?? "",
    policy: "super_admin_mfa",
    operation,
  });
  return admin;
}

export async function assertPlatformSuperAdminApiMutation(input: {
  clerkId: string;
  operation: string;
  request: Request;
}): Promise<AppUserRow> {
  const appUser = await getAppUserByClerkId(input.clerkId);
  if (!appUser || !isPlatformSuperAdmin(appUser.platformRole)) {
    throw new Error("Forbidden");
  }
  await requireServerStepUp({
    clerkId: input.clerkId,
    policy: "super_admin_mfa",
    operation: input.operation,
    factorVerificationAge: await readRequestFactorVerificationAge(input.request),
  });
  return appUser;
}
