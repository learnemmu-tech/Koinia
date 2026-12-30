import Link from "next/link";
import { notFound } from "next/navigation";

import { SuperAdminPageHeader } from "@/components/super-admin/super-admin-page-header";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SUPER_ADMIN_BASE } from "@/lib/auth/auth-paths";
import { requireSecurityDashboardViewer } from "@/lib/security/dashboard-access";
import {
  addSecurityIncidentNoteAction,
  assignSecurityIncidentAction,
  updateSecurityIncidentStatusAction,
} from "@/lib/security/incident-actions";
import { getSecurityIncident } from "@/lib/security/incidents";

export default async function SuperAdminIncidentDetailPage({
  params,
}: {
  params: Promise<{ incidentId: string }>;
}) {
  const viewer = await requireSecurityDashboardViewer("super_admin");
  if (!viewer) notFound();
  const { incidentId } = await params;
  const detail = await getSecurityIncident(viewer.clerkId, incidentId);
  if (!detail) notFound();
  const { incident, events, notes } = detail;

  return (
    <div className="space-y-6">
      <SuperAdminPageHeader
        title={incident.title}
        description={`${incident.classification} · ${incident.severity} · ${incident.status}`}
        actions={
          <Link
            href={`${SUPER_ADMIN_BASE}/security/incidents`}
            className="text-sm text-primary hover:underline"
          >
            Back to incidents
          </Link>
        }
      />
      <section className="space-y-2 rounded-2xl border p-4 text-sm">
        <p className="font-medium">Evidence preservation</p>
        <p className="text-muted-foreground">{incident.evidenceGuidance}</p>
        <p className="font-medium">Safe containment</p>
        <p className="text-muted-foreground">{incident.containmentGuidance}</p>
      </section>
      <form action={updateSecurityIncidentStatusAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="incidentId" value={incident.id} />
        <select name="status" defaultValue={incident.status} className="rounded-md border bg-background px-3 py-2 text-sm">
          <option value="open">Open</option>
          <option value="investigating">Investigating</option>
          <option value="contained">Contained</option>
          <option value="closed">Closed</option>
        </select>
        <Button type="submit">Update status</Button>
      </form>
      <form action={assignSecurityIncidentAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="incidentId" value={incident.id} />
        <input
          name="assignedUserId"
          defaultValue={incident.assignedUserId ?? ""}
          placeholder="Investigator user ID"
          className="rounded-md border bg-background px-3 py-2 text-sm"
        />
        <Button type="submit" variant="outline">
          Assign investigator
        </Button>
      </form>
      <section className="space-y-2">
        <h2 className="font-medium">Linked security events</h2>
        <ul className="divide-y rounded-2xl border">
          {events.map((event) => (
            <li key={event.securityEventId} className="px-4 py-3 text-sm">
              <Link
                href={`${SUPER_ADMIN_BASE}/security/${event.securityEventId}`}
                className="text-primary hover:underline"
              >
                {event.eventType}
              </Link>
              <p className="text-xs text-muted-foreground">{event.correlationId}</p>
            </li>
          ))}
          {events.length === 0 ? (
            <li className="px-4 py-3 text-sm text-muted-foreground">No linked events.</li>
          ) : null}
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="font-medium">Timeline</h2>
        <ul className="divide-y rounded-2xl border">
          {notes.map((note) => (
            <li key={note.id} className="px-4 py-3 text-sm">
              <p>{note.body}</p>
              <p className="text-xs text-muted-foreground">
                {note.kind} · {note.createdAt.toISOString()}
              </p>
            </li>
          ))}
        </ul>
        <form action={addSecurityIncidentNoteAction} className="space-y-2">
          <input type="hidden" name="incidentId" value={incident.id} />
          <Textarea name="body" placeholder="Investigation note. Do not paste secrets or full bank details." />
          <Button type="submit">Add note</Button>
        </form>
      </section>
    </div>
  );
}
