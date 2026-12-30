import Link from "next/link";

import {
  SecurityOutcomeBadge,
  SecuritySeverityBadge,
} from "@/components/security/security-event-badges";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { SecurityDashboardListItem } from "@/lib/security/dashboard-query";

function formatTimestamp(value: Date): string {
  return value.toISOString().replace("T", " ").replace(".000Z", " UTC");
}

export function SecurityEventTable({
  items,
  detailBasePath,
  emptyMessage,
}: {
  items: SecurityDashboardListItem[];
  detailBasePath: string;
  emptyMessage: string;
}) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border/70 bg-card px-6 py-12 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-border/50 bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>When</TableHead>
            <TableHead>Event</TableHead>
            <TableHead>Severity</TableHead>
            <TableHead>Outcome</TableHead>
            <TableHead>Tenant</TableHead>
            <TableHead>Review</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id}>
              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                {formatTimestamp(item.createdAt)}
              </TableCell>
              <TableCell>
                <Link
                  href={`${detailBasePath}/${item.id}`}
                  className="font-medium text-primary hover:underline"
                >
                  {item.eventType}
                </Link>
                <p className="text-xs text-muted-foreground">{item.category}</p>
              </TableCell>
              <TableCell>
                <SecuritySeverityBadge severity={item.severity} />
              </TableCell>
              <TableCell>
                <SecurityOutcomeBadge outcome={item.outcome} />
              </TableCell>
              <TableCell className="text-sm">
                {item.churchName || item.organizationName || "Platform"}
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {item.acknowledged ? "Acknowledged" : "Unreviewed"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
