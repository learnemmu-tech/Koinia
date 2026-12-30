import {
  SecurityOutcomeBadge,
  SecuritySeverityBadge,
} from "@/components/security/security-event-badges";
import { Button } from "@/components/ui/button";
import type { SecurityDashboardDetail } from "@/lib/security/dashboard-query";

function formatTimestamp(value: Date): string {
  return value.toISOString().replace("T", " ").replace(".000Z", " UTC");
}

export function SecurityEventDetail({
  event,
  acknowledgeAction,
}: {
  event: SecurityDashboardDetail;
  acknowledgeAction: (formData: FormData) => Promise<void>;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <SecuritySeverityBadge severity={event.severity} />
        <SecurityOutcomeBadge outcome={event.outcome} />
        <span className="text-sm text-muted-foreground">{event.category}</span>
      </div>
      <dl className="grid gap-3 rounded-2xl border border-border/50 bg-card p-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Event</dt>
          <dd className="text-sm font-medium">{event.eventType}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">When</dt>
          <dd className="text-sm">{formatTimestamp(event.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Actor</dt>
          <dd className="text-sm">
            {event.actorName || event.systemActor || event.actorRole || event.actorKind}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Tenant</dt>
          <dd className="text-sm">
            {[event.organizationName, event.churchName].filter(Boolean).join(" · ") ||
              "Platform"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Correlation ID</dt>
          <dd className="break-all text-sm">{event.correlationId}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Review</dt>
          <dd className="text-sm">
            {event.acknowledged
              ? `Acknowledged${event.reviewedAt ? ` · ${formatTimestamp(event.reviewedAt)}` : ""}`
              : "Unreviewed"}
          </dd>
        </div>
        {event.ipAddress ? (
          <div>
            <dt className="text-xs text-muted-foreground">IP address</dt>
            <dd className="text-sm">{event.ipAddress}</dd>
          </div>
        ) : null}
      </dl>
      <div className="rounded-2xl border border-border/50 bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold">Safe metadata</h2>
        <pre className="overflow-x-auto whitespace-pre-wrap break-all text-xs text-muted-foreground">
          {JSON.stringify(event.metadata, null, 2)}
        </pre>
      </div>
      <p className="text-xs text-muted-foreground">
        Acknowledgement records that this event was reviewed. It does not resolve
        the incident or prove that the underlying activity is safe.
      </p>
      {event.acknowledged ? null : (
        <form action={acknowledgeAction}>
          <input type="hidden" name="eventId" value={event.id} />
          <Button type="submit">Acknowledge event</Button>
        </form>
      )}
    </div>
  );
}
