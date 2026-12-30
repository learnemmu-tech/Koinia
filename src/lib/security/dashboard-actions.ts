"use server";

import { revalidatePath } from "next/cache";

import { requireSecurityDashboardViewer } from "./dashboard-access";
import { acknowledgeSecurityDashboardEvent } from "./dashboard-query";

export async function acknowledgeChurchSecurityEventAction(
  eventId: string
): Promise<{ ok: boolean }> {
  const viewer = await requireSecurityDashboardViewer("church_admin");
  if (!viewer) return { ok: false };
  const ok = await acknowledgeSecurityDashboardEvent(viewer, eventId);
  if (ok) {
    revalidatePath("/dashboard/security");
    revalidatePath(`/dashboard/security/${eventId}`);
  }
  return { ok };
}

export async function acknowledgeBillingSecurityEventAction(
  eventId: string
): Promise<{ ok: boolean }> {
  const viewer = await requireSecurityDashboardViewer("billing_admin");
  if (!viewer) return { ok: false };
  const ok = await acknowledgeSecurityDashboardEvent(viewer, eventId);
  if (ok) {
    revalidatePath("/dashboard/billing/security");
    revalidatePath(`/dashboard/billing/security/${eventId}`);
  }
  return { ok };
}

export async function acknowledgeSuperAdminSecurityEventAction(
  eventId: string
): Promise<{ ok: boolean }> {
  const viewer = await requireSecurityDashboardViewer("super_admin");
  if (!viewer) return { ok: false };
  const { requirePlatformSuperAdminMutation } = await import(
    "@/lib/auth/require-platform-super-admin"
  );
  await requirePlatformSuperAdminMutation("security_event_acknowledge");
  const ok = await acknowledgeSecurityDashboardEvent(viewer, eventId);
  if (ok) {
    revalidatePath("/super-admin/security");
    revalidatePath(`/super-admin/security/${eventId}`);
  }
  return { ok };
}
