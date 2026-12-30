import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { responsiveFilterSelectClass } from "@/lib/responsive-classes";
import { cn } from "@/lib/utils";
import {
  SECURITY_EVENT_CATEGORIES,
  SECURITY_EVENT_OUTCOMES,
  SECURITY_EVENT_SEVERITIES,
} from "@/lib/security/event-types";

const selectClass = cn(
  responsiveFilterSelectClass,
  "rounded-md border border-input bg-background px-3 text-sm"
);

export function SecurityDashboardFilters({
  action,
  q,
  severity,
  category,
  eventType,
  outcome,
  organizationId,
  churchId,
  from,
  to,
  showTenantFilters,
}: {
  action: string;
  q: string;
  severity: string;
  category: string;
  eventType: string;
  outcome: string;
  organizationId?: string;
  churchId?: string;
  from: string;
  to: string;
  showTenantFilters: boolean;
}) {
  return (
    <form
      method="get"
      action={action}
      className="grid gap-3 rounded-2xl border border-border/50 bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="space-y-1.5 lg:col-span-2">
        <Label htmlFor="security-search">Search</Label>
        <Input
          id="security-search"
          name="q"
          defaultValue={q}
          placeholder="Event ID, correlation ID, or event type"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="security-severity">Severity</Label>
        <select
          id="security-severity"
          name="severity"
          defaultValue={severity}
          className={selectClass}
        >
          <option value="">All severities</option>
          {SECURITY_EVENT_SEVERITIES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="security-category">Category</Label>
        <select
          id="security-category"
          name="category"
          defaultValue={category}
          className={selectClass}
        >
          <option value="">All categories</option>
          {SECURITY_EVENT_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="security-outcome">Outcome</Label>
        <select
          id="security-outcome"
          name="outcome"
          defaultValue={outcome}
          className={selectClass}
        >
          <option value="">All outcomes</option>
          {SECURITY_EVENT_OUTCOMES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="security-event-type">Event type</Label>
        <Input
          id="security-event-type"
          name="eventType"
          defaultValue={eventType}
          placeholder="donation.verified"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="security-from">From</Label>
        <Input id="security-from" name="from" type="date" defaultValue={from} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="security-to">To</Label>
        <Input id="security-to" name="to" type="date" defaultValue={to} />
      </div>
      {showTenantFilters ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="security-org">Organization ID</Label>
            <Input
              id="security-org"
              name="organizationId"
              defaultValue={organizationId}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="security-church">Church ID</Label>
            <Input id="security-church" name="churchId" defaultValue={churchId} />
          </div>
        </>
      ) : churchId !== undefined ? (
        <div className="space-y-1.5">
          <Label htmlFor="security-church">Church ID</Label>
          <Input id="security-church" name="churchId" defaultValue={churchId} />
        </div>
      ) : null}
      <div className="flex items-end">
        <Button type="submit" className="w-full sm:w-auto">
          Apply filters
        </Button>
      </div>
    </form>
  );
}
