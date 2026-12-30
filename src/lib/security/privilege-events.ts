import "server-only";

import { db } from "@/db";
import { recordSecurityEventBestEffort } from "./record-event";

export const PRIVILEGE_SECURITY_EVENTS = {
  churchRoleChanged: "privilege.church_role.changed",
  churchMembershipRemoved: "privilege.church_membership.removed",
  churchMembershipApproved: "privilege.church_membership.approved",
  churchMembershipRejected: "privilege.church_membership.rejected",
  denied: "privilege.change.denied",
  organizationSuspended: "privilege.organization.suspended",
  organizationRestored: "privilege.organization.restored",
} as const;

export async function recordPrivilegeSecurityEvent(input: {
  eventType: string;
  outcome: "success" | "denied" | "failed";
  clerkId: string;
  organizationId?: string | null;
  churchId?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  severity?: "important" | "high" | "critical";
}) {
  await recordSecurityEventBestEffort(db, {
    eventType: input.eventType,
    category: input.outcome === "denied" ? "authorization" : "admin",
    severity: input.severity ?? (input.outcome === "denied" ? "high" : "important"),
    outcome: input.outcome,
    actor: { source: "authenticated", clerkId: input.clerkId },
    organizationId: input.organizationId,
    churchId: input.churchId,
    entityType: "membership",
    entityId: input.entityId,
    metadata: input.metadata ?? {},
  });
}
