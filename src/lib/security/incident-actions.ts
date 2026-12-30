"use server";

import { revalidatePath } from "next/cache";

import { requirePlatformSuperAdminMutation } from "@/lib/auth/require-platform-super-admin";
import {
  addSecurityIncidentNote,
  assignSecurityIncident,
  createSecurityIncident,
  INCIDENT_CLASSIFICATIONS,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  updateSecurityIncidentStatus,
} from "./incidents";

async function superAdminClerkId() {
  const admin = await requirePlatformSuperAdminMutation("security_incident");
  if (!admin.clerkId) throw new Error("Sign in required.");
  return admin.clerkId;
}

export async function createSecurityIncidentAction(formData: FormData) {
  const clerkId = await superAdminClerkId();
  const classification = String(formData.get("classification") ?? "other");
  const severity = String(formData.get("severity") ?? "high");
  if (
    !INCIDENT_CLASSIFICATIONS.includes(
      classification as (typeof INCIDENT_CLASSIFICATIONS)[number]
    )
  ) {
    throw new Error("Invalid classification.");
  }
  if (
    !INCIDENT_SEVERITIES.includes(severity as (typeof INCIDENT_SEVERITIES)[number])
  ) {
    throw new Error("Invalid severity.");
  }
  const created = await createSecurityIncident({
    clerkId,
    title: String(formData.get("title") ?? ""),
    classification: classification as (typeof INCIDENT_CLASSIFICATIONS)[number],
    severity: severity as (typeof INCIDENT_SEVERITIES)[number],
    organizationId: String(formData.get("organizationId") ?? "") || null,
    churchId: String(formData.get("churchId") ?? "") || null,
    eventIds: String(formData.get("eventId") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  });
  revalidatePath("/super-admin/security/incidents");
  void created;
}

export async function updateSecurityIncidentStatusAction(formData: FormData) {
  const clerkId = await superAdminClerkId();
  const status = String(formData.get("status") ?? "");
  if (!INCIDENT_STATUSES.includes(status as (typeof INCIDENT_STATUSES)[number])) {
    throw new Error("Invalid status.");
  }
  await updateSecurityIncidentStatus({
    clerkId,
    incidentId: String(formData.get("incidentId") ?? ""),
    status: status as (typeof INCIDENT_STATUSES)[number],
  });
  revalidatePath("/super-admin/security/incidents");
}

export async function addSecurityIncidentNoteAction(formData: FormData) {
  const clerkId = await superAdminClerkId();
  await addSecurityIncidentNote({
    clerkId,
    incidentId: String(formData.get("incidentId") ?? ""),
    body: String(formData.get("body") ?? ""),
  });
  revalidatePath("/super-admin/security/incidents");
}

export async function assignSecurityIncidentAction(formData: FormData) {
  const clerkId = await superAdminClerkId();
  const assigned = String(formData.get("assignedUserId") ?? "").trim();
  await assignSecurityIncident({
    clerkId,
    incidentId: String(formData.get("incidentId") ?? ""),
    assignedUserId: assigned || null,
  });
  revalidatePath("/super-admin/security/incidents");
}
