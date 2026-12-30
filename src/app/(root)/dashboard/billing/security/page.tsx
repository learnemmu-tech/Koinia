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
  title: "Subscription Activity",
};

export default async function BillingSecurityActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireSecurityDashboardViewer("billing_admin");
  if (!viewer) redirect("/dashboard");

  const filters = readSecurityDashboardFilters(await searchParams);
  const result = await listSecurityDashboardEvents(viewer, {
    ...filters,
    organizationId: undefined,
    churchId: undefined,
  });
  const filterParams = {
    q: filters.q,
    severity: filters.severity,
    category: filters.category,
    eventType: filters.eventType,
    outcome: filters.outcome,
    from: filters.from,
    to: filters.to,
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Subscription Activity
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Organization subscription, payment, refund, and dispute events. This
          view does not change billing or payment state.
        </p>
      </header>
      <SecurityDashboardFilters
        action="/dashboard/billing/security"
        showTenantFilters={false}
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
        detailBasePath="/dashboard/billing/security"
        emptyMessage="No subscription security activity is available for your organization."
      />
      <SecurityDashboardPagination
        page={result.page}
        totalPages={result.totalPages}
        totalItems={result.total}
        buildHref={(page) =>
          buildSecurityDashboardHref(
            "/dashboard/billing/security",
            filterParams,
            page
          )
        }
      />
    </div>
  );
}
