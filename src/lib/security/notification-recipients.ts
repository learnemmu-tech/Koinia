import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import {
  churchMemberships,
  churches,
  organizationMemberships,
  users,
} from "@/db/schema";
import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import { roleMeetsMinimum, type MembershipRole } from "@/types/membership";

import type { SecurityNotificationAudience } from "./notification-policy";

export type ResolvedRecipient = {
  userId: string;
  email: string;
  audience: SecurityNotificationAudience;
  churchId?: string | null;
};

async function churchAdminsForChurch(churchId: string): Promise<ResolvedRecipient[]> {
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
    })
    .from(churchMemberships)
    .innerJoin(users, eq(users.id, churchMemberships.userId))
    .where(
      and(
        eq(churchMemberships.churchId, churchId),
        eq(churchMemberships.status, "active"),
        eq(churchMemberships.role, "church_admin")
      )
    );
  return rows.map((row) => ({
    userId: row.userId,
    email: row.email,
    audience: "church_admin" as const,
    churchId,
  }));
}

/**
 * Church Admin subscription notices require a demonstrably affected church.
 * Subscriptions are organization-scoped. A missing church ID is reliable only
 * when the organization has exactly one church. Multi-church organizations
 * without an event church ID do not receive Church Admin subscription notices.
 */
export async function resolveChurchAdminNotificationChurchId(input: {
  eventType: string;
  organizationId?: string | null;
  churchId?: string | null;
}): Promise<string | null> {
  if (input.churchId) {
    const [church] = await db
      .select({
        id: churches.id,
        organizationId: churches.organizationId,
      })
      .from(churches)
      .where(eq(churches.id, input.churchId))
      .limit(1);
    if (!church) return null;
    if (input.organizationId && church.organizationId !== input.organizationId) {
      return null;
    }
    return church.id;
  }

  if (!input.eventType.startsWith("subscription.") || !input.organizationId) {
    return null;
  }

  const orgChurches = await db
    .select({ id: churches.id })
    .from(churches)
    .where(eq(churches.organizationId, input.organizationId));
  if (orgChurches.length !== 1) return null;
  return orgChurches[0]?.id ?? null;
}

async function billingAdminsForOrganization(
  organizationId: string
): Promise<ResolvedRecipient[]> {
  const memberships = await db
    .select({
      userId: users.id,
      email: users.email,
      role: organizationMemberships.role,
    })
    .from(organizationMemberships)
    .innerJoin(users, eq(users.id, organizationMemberships.userId))
    .where(
      and(
        eq(organizationMemberships.organizationId, organizationId),
        eq(organizationMemberships.status, "active")
      )
    );

  const recipients = new Map<string, ResolvedRecipient>();
  for (const row of memberships) {
    if (roleMeetsMinimum(row.role as MembershipRole, "org_admin")) {
      recipients.set(row.userId, {
        userId: row.userId,
        email: row.email,
        audience: "billing_admin",
      });
    }
  }
  return [...recipients.values()];
}

async function platformSuperAdmins(): Promise<ResolvedRecipient[]> {
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      platformRole: users.platformRole,
    })
    .from(users)
    .where(eq(users.platformRole, "super_admin"));
  return rows
    .filter((row) => isPlatformSuperAdmin(row.platformRole))
    .map((row) => ({
      userId: row.userId,
      email: row.email,
      audience: "super_admin" as const,
    }));
}

export async function resolveSecurityNotificationRecipients(input: {
  audiences: SecurityNotificationAudience[];
  eventType: string;
  organizationId?: string | null;
  churchId?: string | null;
}): Promise<ResolvedRecipient[]> {
  const byUser = new Map<string, ResolvedRecipient>();
  const rank: Record<SecurityNotificationAudience, number> = {
    church_admin: 1,
    billing_admin: 2,
    super_admin: 3,
  };

  function consider(recipient: ResolvedRecipient) {
    const existing = byUser.get(recipient.userId);
    if (!existing || rank[recipient.audience] > rank[existing.audience]) {
      byUser.set(recipient.userId, recipient);
    }
  }

  if (input.audiences.includes("church_admin")) {
    const affectedChurchId = await resolveChurchAdminNotificationChurchId({
      eventType: input.eventType,
      organizationId: input.organizationId,
      churchId: input.churchId,
    });
    if (affectedChurchId) {
      for (const recipient of await churchAdminsForChurch(affectedChurchId)) {
        consider(recipient);
      }
    }
  }
  if (input.audiences.includes("billing_admin") && input.organizationId) {
    for (const recipient of await billingAdminsForOrganization(
      input.organizationId
    )) {
      consider(recipient);
    }
  }
  if (input.audiences.includes("super_admin")) {
    for (const recipient of await platformSuperAdmins()) consider(recipient);
  }
  return [...byUser.values()];
}

export async function recipientStillAuthorized(input: {
  userId: string;
  audience: SecurityNotificationAudience;
  organizationId?: string | null;
  churchId?: string | null;
}): Promise<boolean> {
  const [user] = await db
    .select({
      id: users.id,
      platformRole: users.platformRole,
    })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (!user) return false;

  if (input.audience === "super_admin") {
    return isPlatformSuperAdmin(user.platformRole);
  }

  if (input.audience === "billing_admin") {
    if (!input.organizationId) return false;
    const [membership] = await db
      .select({
        role: organizationMemberships.role,
        status: organizationMemberships.status,
      })
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.userId, input.userId),
          eq(organizationMemberships.organizationId, input.organizationId)
        )
      )
      .limit(1);
    return (
      membership?.status === "active" &&
      roleMeetsMinimum(membership.role as MembershipRole, "org_admin")
    );
  }

  if (!input.churchId) return false;
  const [membership] = await db
    .select({
      role: churchMemberships.role,
      status: churchMemberships.status,
    })
    .from(churchMemberships)
    .where(
      and(
        eq(churchMemberships.userId, input.userId),
        eq(churchMemberships.churchId, input.churchId)
      )
    )
    .limit(1);
  return membership?.status === "active" && membership.role === "church_admin";
}
