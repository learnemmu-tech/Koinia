export const EMAIL_LOG_STATUSES = [
  "queued",
  "submitted",
  "delayed",
  "delivered",
  "bounced",
  "complained",
  "failed",
] as const;

export type EmailLogStatus = (typeof EMAIL_LOG_STATUSES)[number];

const STATUS_RANK: Record<EmailLogStatus, number> = {
  queued: 0,
  submitted: 1,
  delayed: 2,
  delivered: 3,
  bounced: 4,
  complained: 4,
  failed: 4,
};

export function emailStatusRank(status: string): number {
  return STATUS_RANK[status as EmailLogStatus] ?? -1;
}

export function canAdvanceEmailStatus(
  current: string,
  next: string
): boolean {
  const currentRank = emailStatusRank(current);
  const nextRank = emailStatusRank(next);
  if (nextRank < 0) return false;
  if (currentRank < 0) return true;
  // Terminal provider outcomes must not overwrite each other or regress.
  if (currentRank >= 4) return false;
  if (current === "delivered" && nextRank < 4) return false;
  return nextRank >= currentRank && current !== next;
}

export function isTerminalEmailStatus(status: string): boolean {
  return emailStatusRank(status) >= 4;
}

export function mapResendEventToStatus(eventType: string): EmailLogStatus | null {
  switch (eventType) {
    case "email.sent":
      return "submitted";
    case "email.delivered":
      return "delivered";
    case "email.delivery_delayed":
      return "delayed";
    case "email.bounced":
      return "bounced";
    case "email.complained":
      return "complained";
    case "email.failed":
      return "failed";
    default:
      return null;
  }
}
