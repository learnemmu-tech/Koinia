import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function SecuritySeverityBadge({ severity }: { severity: string }) {
  return (
    <Badge
      variant={
        severity === "critical" || severity === "high" ? "destructive" : "secondary"
      }
      className={cn(
        severity === "critical" && "bg-destructive",
        severity === "important" && "bg-amber-500/15 text-amber-800 dark:text-amber-200"
      )}
    >
      {severity}
    </Badge>
  );
}

export function SecurityOutcomeBadge({ outcome }: { outcome: string }) {
  return <Badge variant="outline">{outcome}</Badge>;
}
