import "server-only";

import { auth } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import {
  churchMemberships,
  churches,
  organizationMemberships,
} from "@/db/schema";
import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { roleMeetsMinimum, type MembershipRole } from "@/types/membership";

export type SecurityDashboardAudience =
  | "super_admin"
  | "church_admin"
  | "billing_admin";

export type SecurityDashboardViewer = {
  userId: string;
  clerkId: string;
  audience: SecurityDashboardAudience;
  organizationId: string | null;
  churchIds: string[];
};

export async function requireSecurityDashboardViewer(
  audience: SecurityDashboardAudience
): Promise<SecurityDashboardViewer | null> {
  const { userId: clerkId } = await auth();
  if (!clerkId) return null;
  const appUser = await getAppUserByClerkId(clerkId);
  if (!appUser) return null;

  if (audience === "super_admin") {
    if (!isPlatformSuperAdmin(appUser.platformRole)) return null;
    return {
      userId: appUser.id,
      clerkId,
      audience,
      organizationId: null,
      churchIds: [],
    };
  }

  if (audience === "billing_admin") {
    const organizationId = appUser.organizationId?.trim() || "";
    if (!organizationId) return null;
    const [membership] = await db
      .select({
        role: organizationMemberships.role,
        status: organizationMemberships.status,
      })
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.userId, appUser.id),
          eq(organizationMemberships.organizationId, organizationId)
        )
      )
      .limit(1);
    if (
      membership?.status !== "active" ||
      !roleMeetsMinimum(membership.role as MembershipRole, "org_admin")
    ) {
      return null;
    }
    return {
      userId: appUser.id,
      clerkId,
      audience,
      organizationId,
      churchIds: [],
    };
  }

  const rows = await db
    .select({
      churchId: churchMemberships.churchId,
      organizationId: churches.organizationId,
    })
    .from(churchMemberships)
    .innerJoin(churches, eq(churches.id, churchMemberships.churchId))
    .where(
      and(
        eq(churchMemberships.userId, appUser.id),
        eq(churchMemberships.status, "active"),
        eq(churchMemberships.role, "church_admin")
      )
    );
  if (rows.length === 0) return null;
  return {
    userId: appUser.id,
    clerkId,
    audience: "church_admin",
    organizationId: rows[0]?.organizationId ?? appUser.organizationId ?? null,
    churchIds: [...new Set(rows.map((row) => row.churchId))],
  };
}
