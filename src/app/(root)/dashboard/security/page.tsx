import { redirect } from "next/navigation";

import { SecurityDashboardFilters } from "@/components/security/security-dashboard-filters";
import { SecurityDashboardPagination } from "@/components/security/security-dashboard-pagination";
import { SecurityEventTable } from "@/components/security/security-event-table";
import { requireSecurityDashboardViewer } from "@/lib/security/dashboard-access";
import {
  buildSecurityDashboardHref,
  readSecurityDashboardFilters,
} from "@/lib/security/dashboard-page";
import { listSecurityDashboardEvents } from "@/lib/security/dashboard-query";

export const metadata = {
  title: "Security Activity",
};

export default async function ChurchSecurityActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireSecurityDashboardViewer("church_admin");
  if (!viewer) redirect("/dashboard");

  const filters = readSecurityDashboardFilters(await searchParams);
  const result = await listSecurityDashboardEvents(viewer, filters);
  const filterParams = {
    q: filters.q,
    severity: filters.severity,
    category: filters.category,
    eventType: filters.eventType,
    outcome: filters.outcome,
    churchId: filters.churchId,
    from: filters.from,
    to: filters.to,
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Security Activity</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Donation, receiving-method, and church-associated subscription status
          events for churches you administer. Other churches and billing details
          are not shown.
        </p>
      </header>
      <SecurityDashboardFilters
        action="/dashboard/security"
        showTenantFilters={false}
        churchId={viewer.churchIds.length > 1 ? filters.churchId : undefined}
        q={filters.q}
        severity={filters.severity}
        category={filters.category}
        eventType={filters.eventType}
        outcome={filters.outcome}
        from={filters.from}
        to={filters.to}
      />
      <SecurityEventTable
        items={result.items}
        detailBasePath="/dashboard/security"
        emptyMessage="No security activity is available for your church."
      />
      <SecurityDashboardPagination
        page={result.page}
        totalPages={result.totalPages}
        totalItems={result.total}
        buildHref={(page) =>
          buildSecurityDashboardHref("/dashboard/security", filterParams, page)
        }
      />
    </div>
  );
}
