import { SecurityDashboardFilters } from "@/components/security/security-dashboard-filters";
import { SecurityDashboardPagination } from "@/components/security/security-dashboard-pagination";
import { SecurityEventTable } from "@/components/security/security-event-table";
import { SuperAdminPageHeader } from "@/components/super-admin/super-admin-page-header";
import { SUPER_ADMIN_BASE } from "@/lib/auth/auth-paths";
import { requireSecurityDashboardViewer } from "@/lib/security/dashboard-access";
import {
  buildSecurityDashboardHref,
  readSecurityDashboardFilters,
} from "@/lib/security/dashboard-page";
import {
  getSuperAdminSecurityOperations,
  listSecurityDashboardEvents,
} from "@/lib/security/dashboard-query";

export default async function SuperAdminSecurityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireSecurityDashboardViewer("super_admin");
  if (!viewer) {
    return (
      <p className="text-sm text-muted-foreground">
        Super Admin access is required to view the Security Center.
      </p>
    );
  }

  const filters = readSecurityDashboardFilters(await searchParams);
  const [result, operations] = await Promise.all([
    listSecurityDashboardEvents(viewer, filters),
    getSuperAdminSecurityOperations(),
  ]);
  const filterParams = {
    q: filters.q,
    severity: filters.severity,
    category: filters.category,
    eventType: filters.eventType,
    outcome: filters.outcome,
    organizationId: filters.organizationId,
    churchId: filters.churchId,
    from: filters.from,
    to: filters.to,
  };

  return (
    <div className="space-y-6">
      <SuperAdminPageHeader
        title="Security Center"
        description="Platform-wide security and financial activity. Acknowledgement is a review marker, not incident resolution."
        actions={
          <a href={`${SUPER_ADMIN_BASE}/security/incidents`} className="text-sm text-primary hover:underline">
            Incidents
          </a>
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/50 bg-card p-4">
          <p className="text-xs text-muted-foreground">Dead-letter notifications</p>
          <p className="text-2xl font-semibold">{operations.count}</p>
        </div>
        <div className="rounded-2xl border border-border/50 bg-card p-4">
          <p className="text-xs text-muted-foreground">Oldest dead-letter age</p>
          <p className="text-2xl font-semibold">
            {operations.oldestDeadLetterAgeSeconds == null
              ? "None"
              : `${operations.oldestDeadLetterAgeSeconds}s`}
          </p>
        </div>
        <div className="rounded-2xl border border-border/50 bg-card p-4">
          <p className="text-xs text-muted-foreground">Matching events</p>
          <p className="text-2xl font-semibold">{result.total}</p>
        </div>
      </div>
      <SecurityDashboardFilters
        action={`${SUPER_ADMIN_BASE}/security`}
        showTenantFilters
        {...filterParams}
      />
      <SecurityEventTable
        items={result.items}
        detailBasePath={`${SUPER_ADMIN_BASE}/security`}
        emptyMessage="No security events match the current filters."
      />
      <SecurityDashboardPagination
        page={result.page}
        totalPages={result.totalPages}
        totalItems={result.total}
        buildHref={(page) =>
          buildSecurityDashboardHref(`${SUPER_ADMIN_BASE}/security`, filterParams, page)
        }
      />
    </div>
  );
}
