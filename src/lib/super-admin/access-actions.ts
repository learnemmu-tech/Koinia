"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { db } from "@/db";
import { organizations } from "@/db/schema";
import { SUPER_ADMIN_BASE } from "@/lib/auth/auth-paths";
import { requirePlatformSuperAdmin } from "@/lib/auth/require-platform-super-admin";
import { isPostgresUuid } from "@/lib/postgres/uuid";
import {
  PRIVILEGE_SECURITY_EVENTS,
  recordPrivilegeSecurityEvent,
} from "@/lib/security/privilege-events";
import { requireServerStepUp, StepUpRequiredError } from "@/lib/security/step-up";

export type SuperAdminOrganizationAccess = "active" | "suspended";

export type SuperAdminOrganizationAccessResult =
  | { ok: true; status: SuperAdminOrganizationAccess }
  | { ok: false; error: string };

async function setOrganizationAccessStatus(
  organizationId: string,
  access: SuperAdminOrganizationAccess
): Promise<SuperAdminOrganizationAccessResult> {
  const actor = await requirePlatformSuperAdmin();
  try {
    await requireServerStepUp({
      clerkId: actor.clerkId ?? "",
      policy: "super_admin_mfa",
      operation: access === "suspended" ? "organization_suspend" : "organization_restore",
      organizationId,
    });
  } catch (error) {
    if (error instanceof StepUpRequiredError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }

  const id = organizationId.trim();
  if (!isPostgresUuid(id)) {
    return { ok: false, error: "Invalid organization." };
  }

  const [existing] = await db
    .select({ id: organizations.id, status: organizations.status })
    .from(organizations)
    .where(eq(organizations.id, id))
    .limit(1);

  if (!existing) {
    return { ok: false, error: "Organization not found." };
  }

  await db
    .update(organizations)
    .set({
      status: access,
      updatedAt: new Date(),
    })
    .where(eq(organizations.id, id));

  await recordPrivilegeSecurityEvent({
    eventType:
      access === "suspended"
        ? PRIVILEGE_SECURITY_EVENTS.organizationSuspended
        : PRIVILEGE_SECURITY_EVENTS.organizationRestored,
    outcome: "success",
    clerkId: actor.clerkId ?? "",
    organizationId: id,
    entityId: id,
    severity: "high",
    metadata: { status: access },
  });

  revalidatePath(SUPER_ADMIN_BASE);
  revalidatePath(`${SUPER_ADMIN_BASE}/organizations`);
  revalidatePath(`${SUPER_ADMIN_BASE}/organizations/${id}`);

  return { ok: true, status: access };
}

export async function suspendOrganizationAccessAction(
  organizationId: string
): Promise<SuperAdminOrganizationAccessResult> {
  return setOrganizationAccessStatus(organizationId, "suspended");
}

export async function activateOrganizationAccessAction(
  organizationId: string
): Promise<SuperAdminOrganizationAccessResult> {
  return setOrganizationAccessStatus(organizationId, "active");
}
