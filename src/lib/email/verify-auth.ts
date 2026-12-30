import "server-only";

import { clerkClient } from "@clerk/nextjs/server";

import {
  AuthContextConflictError,
  resolveRequestIdentity,
} from "@/lib/auth/request-identity";

export type VerifiedAuthUser = {
  uid: string;
  email: string | undefined;
};

export type ClerkIdentity = {
  uid: string;
  email: string | undefined;
  displayName: string;
  emailVerified: boolean;
};

function primaryEmailFromClerkUser(user: {
  primaryEmailAddress?: { emailAddress: string; verification?: { status?: string | null } | null } | null;
  emailAddresses: Array<{
    emailAddress: string;
    verification?: { status?: string | null } | null;
  }>;
}): { email: string | undefined; emailVerified: boolean } {
  const primary =
    user.primaryEmailAddress ?? user.emailAddresses[0] ?? null;
  return {
    email: primary?.emailAddress,
    emailVerified: primary?.verification?.status === "verified",
  };
}

async function identityFromUserId(uid: string): Promise<ClerkIdentity | null> {
  try {
    const client = await clerkClient();
    const user = await client.users.getUser(uid);
    const { email, emailVerified } = primaryEmailFromClerkUser(user);
    const displayName = [user.firstName, user.lastName]
      .filter(Boolean)
      .join(" ")
      .trim();
    return { uid, email, displayName, emailVerified };
  } catch {
    return null;
  }
}

export async function getClerkIdentity(
  userId: string
): Promise<ClerkIdentity | null> {
  return identityFromUserId(userId);
}

export async function verifyBearerToken(
  request: Request
): Promise<VerifiedAuthUser | null> {
  try {
    const identity = await resolveRequestIdentity(request);
    if (!identity) return null;
    return { uid: identity.uid, email: identity.email };
  } catch (error) {
    if (error instanceof AuthContextConflictError) return null;
    return null;
  }
}
