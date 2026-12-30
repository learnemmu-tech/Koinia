import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { SecurityEventDetail } from "@/components/security/security-event-detail";
import { acknowledgeBillingSecurityEventAction } from "@/lib/security/dashboard-actions";
import { requireSecurityDashboardViewer } from "@/lib/security/dashboard-access";
import { getSecurityDashboardEvent } from "@/lib/security/dashboard-query";

async function acknowledge(formData: FormData) {
  "use server";
  const eventId = String(formData.get("eventId") ?? "");
  await acknowledgeBillingSecurityEventAction(eventId);
}

export default async function BillingSecurityEventPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const viewer = await requireSecurityDashboardViewer("billing_admin");
  if (!viewer) redirect("/dashboard");
  const { eventId } = await params;
  const event = await getSecurityDashboardEvent(viewer, eventId);
  if (!event) notFound();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <Link
        href="/dashboard/billing/security"
        className="text-sm text-primary hover:underline"
      >
        Back to Subscription Activity
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">
        Subscription event
      </h1>
      <SecurityEventDetail event={event} acknowledgeAction={acknowledge} />
    </div>
  );
}
