import Link from "next/link";

import { SuperAdminPageHeader } from "@/components/super-admin/super-admin-page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SUPER_ADMIN_BASE } from "@/lib/auth/auth-paths";
import { requireSecurityDashboardViewer } from "@/lib/security/dashboard-access";
import { createSecurityIncidentAction } from "@/lib/security/incident-actions";
import { listSecurityIncidents } from "@/lib/security/incidents";

export default async function SuperAdminIncidentsPage() {
  const viewer = await requireSecurityDashboardViewer("super_admin");
  if (!viewer) {
    return (
      <p className="text-sm text-muted-foreground">
        Super Admin access is required to review incidents.
      </p>
    );
  }
  const incidents = await listSecurityIncidents(viewer.clerkId);

  return (
    <div className="space-y-6">
      <SuperAdminPageHeader
        title="Security incidents"
        description="Investigation records for grouped security events. Containment uses existing authorized workflows and is never applied automatically."
        actions={
          <Link
            href={`${SUPER_ADMIN_BASE}/security`}
            className="text-sm text-primary hover:underline"
          >
            Back to Security Center
          </Link>
        }
      />
      <form action={createSecurityIncidentAction} className="grid gap-3 rounded-2xl border p-4 sm:grid-cols-2">
        <Input name="title" placeholder="Incident title" required />
        <select name="classification" className="rounded-md border bg-background px-3 py-2 text-sm" defaultValue="financial">
          <option value="authentication">Authentication</option>
          <option value="authorization">Authorization</option>
          <option value="financial">Financial</option>
          <option value="webhook">Webhook</option>
          <option value="infrastructure">Infrastructure</option>
          <option value="other">Other</option>
        </select>
        <select name="severity" className="rounded-md border bg-background px-3 py-2 text-sm" defaultValue="high">
          <option value="important">Important</option>
          <option value="high">High</option>
          <option value="critical">Critical</option>
        </select>
        <Input name="eventId" placeholder="Related security event ID" />
        <Input name="organizationId" placeholder="Organization ID (optional)" />
        <Input name="churchId" placeholder="Church ID (optional)" />
        <Button type="submit">Open incident</Button>
      </form>
      <ul className="divide-y rounded-2xl border">
        {incidents.map((incident) => (
          <li key={incident.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="font-medium">{incident.title}</p>
              <p className="text-xs text-muted-foreground">
                {incident.classification} · {incident.severity} · {incident.status}
              </p>
            </div>
            <Link
              href={`${SUPER_ADMIN_BASE}/security/incidents/${incident.id}`}
              className="text-sm text-primary hover:underline"
            >
              Review
            </Link>
          </li>
        ))}
        {incidents.length === 0 ? (
          <li className="px-4 py-6 text-sm text-muted-foreground">No incidents recorded.</li>
        ) : null}
      </ul>
    </div>
  );
}
