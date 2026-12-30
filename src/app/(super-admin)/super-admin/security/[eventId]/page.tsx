import Link from "next/link";
import { notFound } from "next/navigation";

import { SecurityEventDetail } from "@/components/security/security-event-detail";
import { SuperAdminPageHeader } from "@/components/super-admin/super-admin-page-header";
import { SUPER_ADMIN_BASE } from "@/lib/auth/auth-paths";
import { acknowledgeSuperAdminSecurityEventAction } from "@/lib/security/dashboard-actions";
import { requireSecurityDashboardViewer } from "@/lib/security/dashboard-access";
import { getSecurityDashboardEvent } from "@/lib/security/dashboard-query";

async function acknowledge(formData: FormData) {
  "use server";
  const eventId = String(formData.get("eventId") ?? "");
  await acknowledgeSuperAdminSecurityEventAction(eventId);
}

export default async function SuperAdminSecurityEventPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const viewer = await requireSecurityDashboardViewer("super_admin");
  if (!viewer) notFound();
  const { eventId } = await params;
  const event = await getSecurityDashboardEvent(viewer, eventId);
  if (!event) notFound();

  return (
    <div className="space-y-6">
      <SuperAdminPageHeader
        title="Security event"
        description="Safe event detail for platform review."
        actions={
          <Link
            href={`${SUPER_ADMIN_BASE}/security`}
            className="text-sm text-primary hover:underline"
          >
            Back to Security Center
          </Link>
        }
      />
      <SecurityEventDetail event={event} acknowledgeAction={acknowledge} />
    </div>
  );
}
