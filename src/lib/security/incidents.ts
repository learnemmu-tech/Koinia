import "server-only";

import { desc, eq } from "drizzle-orm";

import { db } from "@/db";
import {
  securityIncidentEvents,
  securityIncidentNotes,
  securityIncidents,
  securityEvents,
} from "@/db/schema";
import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";

import { recordSecurityEventBestEffort } from "./record-event";

export const INCIDENT_CLASSIFICATIONS = [
  "authentication",
  "authorization",
  "financial",
  "webhook",
  "infrastructure",
  "other",
] as const;
export const INCIDENT_STATUSES = [
  "open",
  "investigating",
  "contained",
  "closed",
] as const;
export const INCIDENT_SEVERITIES = ["important", "high", "critical"] as const;

export const DEFAULT_EVIDENCE_GUIDANCE =
  "Preserve security_events, database_audit_log, and archive batches. Do not edit original event rows. Export correlation IDs and timestamps only. Do not copy bank numbers, UPI IDs, OTPs, or session tokens into notes.";

export const DEFAULT_CONTAINMENT_GUIDANCE =
  "Use existing authorized workflows if containment is required: suspend organization access, disable a receiving method after step-up and approval, or rotate credentials in the provider dashboard. Do not modify donation records, cancel subscriptions, or suspend users from this incident screen.";

async function requireSuperAdmin(clerkId: string) {
  const user = await getAppUserByClerkId(clerkId);
  if (!user || !isPlatformSuperAdmin(user.platformRole)) {
    throw new Error("Super Admin access is required.");
  }
  return user;
}

export async function listSecurityIncidents(clerkId: string) {
  await requireSuperAdmin(clerkId);
  return db
    .select()
    .from(securityIncidents)
    .orderBy(desc(securityIncidents.createdAt))
    .limit(100);
}

export async function getSecurityIncident(clerkId: string, incidentId: string) {
  await requireSuperAdmin(clerkId);
  const [incident] = await db
    .select()
    .from(securityIncidents)
    .where(eq(securityIncidents.id, incidentId))
    .limit(1);
  if (!incident) return null;
  const [events, notes] = await Promise.all([
    db
      .select({
        securityEventId: securityIncidentEvents.securityEventId,
        eventType: securityEvents.eventType,
        createdAt: securityEvents.createdAt,
        correlationId: securityEvents.correlationId,
      })
      .from(securityIncidentEvents)
      .innerJoin(
        securityEvents,
        eq(securityEvents.id, securityIncidentEvents.securityEventId)
      )
      .where(eq(securityIncidentEvents.incidentId, incidentId)),
    db
      .select()
      .from(securityIncidentNotes)
      .where(eq(securityIncidentNotes.incidentId, incidentId))
      .orderBy(securityIncidentNotes.createdAt),
  ]);
  return { incident, events, notes };
}

export async function createSecurityIncident(input: {
  clerkId: string;
  title: string;
  classification: (typeof INCIDENT_CLASSIFICATIONS)[number];
  severity: (typeof INCIDENT_SEVERITIES)[number];
  organizationId?: string | null;
  churchId?: string | null;
  eventIds?: string[];
}) {
  const user = await requireSuperAdmin(input.clerkId);
  const title = input.title.trim().slice(0, 160);
  if (title.length < 4) throw new Error("Enter an incident title.");
  const [created] = await db
    .insert(securityIncidents)
    .values({
      title,
      classification: input.classification,
      severity: input.severity,
      status: "open",
      organizationId: input.organizationId ?? null,
      churchId: input.churchId ?? null,
      createdByUserId: user.id,
      evidenceGuidance: DEFAULT_EVIDENCE_GUIDANCE,
      containmentGuidance: DEFAULT_CONTAINMENT_GUIDANCE,
    })
    .returning();
  if (!created) throw new Error("Could not create the incident.");
  await db.insert(securityIncidentNotes).values({
    incidentId: created.id,
    authorUserId: user.id,
    kind: "status",
    body: "Incident opened.",
  });
  for (const eventId of input.eventIds ?? []) {
    await db
      .insert(securityIncidentEvents)
      .values({ incidentId: created.id, securityEventId: eventId })
      .onConflictDoNothing({
        target: [
          securityIncidentEvents.incidentId,
          securityIncidentEvents.securityEventId,
        ],
      });
  }
  await recordSecurityEventBestEffort(db, {
    eventType: "security.incident.opened",
    category: "admin",
    severity: input.severity,
    outcome: "success",
    actor: { source: "authenticated", clerkId: input.clerkId },
    organizationId: input.organizationId,
    churchId: input.churchId,
    entityType: "security_incident",
    entityId: created.id,
    metadata: { classification: input.classification, status: "open" },
  });
  return created;
}

export async function updateSecurityIncidentStatus(input: {
  clerkId: string;
  incidentId: string;
  status: (typeof INCIDENT_STATUSES)[number];
}) {
  const user = await requireSuperAdmin(input.clerkId);
  const [existing] = await db
    .select()
    .from(securityIncidents)
    .where(eq(securityIncidents.id, input.incidentId))
    .limit(1);
  if (!existing) throw new Error("Incident not found.");
  await db
    .update(securityIncidents)
    .set({
      status: input.status,
      closedAt: input.status === "closed" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(securityIncidents.id, input.incidentId));
  await db.insert(securityIncidentNotes).values({
    incidentId: input.incidentId,
    authorUserId: user.id,
    kind: "status",
    body: `Status changed from ${existing.status} to ${input.status}.`,
  });
}

export async function assignSecurityIncident(input: {
  clerkId: string;
  incidentId: string;
  assignedUserId: string | null;
}) {
  const user = await requireSuperAdmin(input.clerkId);
  await db
    .update(securityIncidents)
    .set({ assignedUserId: input.assignedUserId, updatedAt: new Date() })
    .where(eq(securityIncidents.id, input.incidentId));
  await db.insert(securityIncidentNotes).values({
    incidentId: input.incidentId,
    authorUserId: user.id,
    kind: "assignment",
    body: input.assignedUserId
      ? "Investigator assigned."
      : "Investigator unassigned.",
  });
}

export async function addSecurityIncidentNote(input: {
  clerkId: string;
  incidentId: string;
  body: string;
}) {
  const user = await requireSuperAdmin(input.clerkId);
  const body = input.body.trim().slice(0, 2000);
  if (body.length < 2) throw new Error("Enter an investigation note.");
  const [incident] = await db
    .select({ id: securityIncidents.id })
    .from(securityIncidents)
    .where(eq(securityIncidents.id, input.incidentId))
    .limit(1);
  if (!incident) throw new Error("Incident not found.");
  await db.insert(securityIncidentNotes).values({
    incidentId: input.incidentId,
    authorUserId: user.id,
    kind: "note",
    body,
  });
}

export async function churchAdminCannotReadIncident(
  clerkId: string,
  incidentId: string
) {
  try {
    await getSecurityIncident(clerkId, incidentId);
    return false;
  } catch {
    return true;
  }
}
