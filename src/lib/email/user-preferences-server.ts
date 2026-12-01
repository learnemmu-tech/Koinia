import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { isPostgresUuid } from "@/lib/postgres/uuid";
import {
  canSendPreferenceEmail,
  DEFAULT_EMAIL_PREFERENCES,
  normalizeEmailPreferences,
} from "./preferences";
import type { EmailNotificationPreferences, EmailPreferenceKey } from "./types";

export async function getUserEmailPreferences(
  userId: string
): Promise<EmailNotificationPreferences> {
  try {
    const byClerk = await getAppUserByClerkId(userId);
    if (byClerk) return normalizeEmailPreferences(byClerk.emailPreferences);
    if (isPostgresUuid(userId)) {
      const [row] = await db
        .select({ emailPreferences: users.emailPreferences })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (row) return normalizeEmailPreferences(row.emailPreferences);
    }
    return { ...DEFAULT_EMAIL_PREFERENCES };
  } catch (error) {
    console.error("[email] Failed to load user preferences:", error);
    return { ...DEFAULT_EMAIL_PREFERENCES };
  }
}

export async function shouldSendUserEmail(
  userId: string | undefined,
  preference: EmailPreferenceKey
): Promise<boolean> {
  if (!userId) return true;
  const preferences = await getUserEmailPreferences(userId);
  return canSendPreferenceEmail(preferences, preference);
}

export async function saveUserEmailPreferences(
  clerkId: string,
  preferences: EmailNotificationPreferences
): Promise<void> {
  const appUser = await getAppUserByClerkId(clerkId);
  if (!appUser) throw new Error("User not found.");
  await db
    .update(users)
    .set({ emailPreferences: preferences, updatedAt: new Date() })
    .where(eq(users.id, appUser.id));
}
