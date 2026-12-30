import Link from "next/link";

import { Button } from "@/components/ui/button";

export function SecurityDashboardPagination({
  page,
  totalPages,
  totalItems,
  buildHref,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  buildHref: (page: number) => string;
}) {
  if (totalItems <= 0 || totalPages <= 1) return null;
  return (
    <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-border/50 bg-card px-4 py-3 sm:flex-row">
      <p className="text-xs text-muted-foreground">
        Page {page} of {totalPages} · {totalItems} events
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={buildHref(page - 1)}>Previous</Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Previous
          </Button>
        )}
        {page < totalPages ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={buildHref(page + 1)}>Next</Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Next
          </Button>
        )}
      </div>
    </div>
  );
}
