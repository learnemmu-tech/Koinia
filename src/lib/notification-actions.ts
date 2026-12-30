"use server";

import { auth } from "@clerk/nextjs/server";

import {
  listUserNotifications,
  markAllNotificationsRead as markAllRead,
  markNotificationRead as markRead,
} from "@/lib/postgres/features";
import type { FirebaseNotification } from "@/types/firebase-notification";

async function signedInClerkId(): Promise<string | null> {
  try {
    const { userId } = await auth();
    return userId?.trim() || null;
  } catch {
    return null;
  }
}

export async function fetchUserNotifications(
  _clientUserId?: string
): Promise<FirebaseNotification[]> {
  const clerkId = await signedInClerkId();
  if (!clerkId) return [];
  try {
    return await listUserNotifications(clerkId);
  } catch (error) {
    console.error("[notifications] list failed", error);
    return [];
  }
}

export async function markNotificationReadAction(
  _clientUserId: string,
  notificationId: string
): Promise<void> {
  const clerkId = await signedInClerkId();
  if (!clerkId) return;
  await markRead(clerkId, notificationId);
}

export async function markAllNotificationsReadAction(
  _clientUserId: string,
  notificationIds: string[]
): Promise<void> {
  const clerkId = await signedInClerkId();
  if (!clerkId) return;
  await markAllRead(clerkId, notificationIds);
}
