/** Pure decision for webhook retries. Processed means the database update committed. */
export function webhookDeliveryAction(
  inserted: boolean,
  processedAt: Date | null
): "process" | "already_processed" {
  if (processedAt) return "already_processed";
  if (inserted) return "process";
  // A previous attempt failed and released its claim. The retry may process.
  return "process";
}
