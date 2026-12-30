import "server-only";

import { and, eq, gt, lt, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { clientIpFromRequest as trustedClientIpFromRequest } from "@/lib/security/client-ip";
import { recordSecurityEventBestEffort } from "@/lib/security/record-event";

const CONNECTION_ACTION = "client.connection";
const DEDUPE_MS = 12 * 60 * 60 * 1000;
export const CONNECTION_AUDIT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

type ConnectionUser = {
  id: string;
  organizationId: string | null;
  activeChurchId: string | null;
};

/**
 * Connection audit retention: rows are deduped for 12 hours and are not
 * exposed by application APIs. Connection rows older than 90 days are
 * purged by the trial cron. Signup IP is stored separately on `users`
 * and is not overwritten by later sign-ins.
 */
export function clientIpFromRequest(request: Request): string | null {
  return trustedClientIpFromRequest(request);
}

/**
 * Records a connection in audit_logs. Called from POST /api/auth/sync-profile
 * after the application user exists. The address comes only from trusted
 * proxy headers. The same user and address are not written again for 12 hours.
 */
export async function recordClientConnection(
  request: Request,
  appUser: ConnectionUser
): Promise<void> {
  const ipAddress = clientIpFromRequest(request);
  if (!ipAddress) return;

  const userAgent = request.headers.get("user-agent")?.slice(0, 512) ?? null;
  const since = new Date(Date.now() - DEDUPE_MS);
  const recent = await db
    .select({ id: auditLogs.id })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.actorUserId, appUser.id),
        eq(auditLogs.action, CONNECTION_ACTION),
        gt(auditLogs.createdAt, since),
        sql`${auditLogs.metadata}->>'ipAddress' = ${ipAddress}`
      )
    )
    .limit(1);
  if (recent[0]) return;

  await db.insert(auditLogs).values({
    actorUserId: appUser.id,
    action: CONNECTION_ACTION,
    organizationId: appUser.organizationId,
    churchId: appUser.activeChurchId,
    entityType: "user",
    entityId: appUser.id,
    metadata: { ipAddress, userAgent },
  });
}

export async function countExpiredConnectionAudits(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - CONNECTION_AUDIT_RETENTION_MS);
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(
      and(eq(auditLogs.action, CONNECTION_ACTION), lt(auditLogs.createdAt, cutoff))
    );
  return Number(row?.count ?? 0);
}

/**
 * Deletes connection audits older than 90 days. Called from the trial cron.
 * This cleanup is limited to `audit_logs.action = client.connection`.
 * It does not delete donation verification rows, other audit_logs actions,
 * signup IP columns, or `security_events` financial/security evidence.
 */
export async function purgeExpiredConnectionAudits(): Promise<number> {
  const cutoff = new Date(Date.now() - CONNECTION_AUDIT_RETENTION_MS);
  const removed = await db
    .delete(auditLogs)
    .where(
      and(
        eq(auditLogs.action, CONNECTION_ACTION),
        lt(auditLogs.createdAt, cutoff)
      )
    )
    .returning({ id: auditLogs.id });
  return removed.length;
}

export async function monitorExpiredConnectionAudits(): Promise<{
  remaining: number;
  overdue: boolean;
}> {
  const remaining = await countExpiredConnectionAudits();
  if (remaining > 0) {
    console.error("[connection-audit] retention overdue", { remaining });
    await recordSecurityEventBestEffort(db, {
      eventType: "security.retention.connection_audit_overdue",
      category: "audit",
      severity: "high",
      outcome: "detected",
      actor: { source: "system", systemActor: "system.cron" },
      entityType: "audit_logs",
      entityId: "client.connection",
      metadata: { remaining, retentionDays: 90 },
    });
  }
  return { remaining, overdue: remaining > 0 };
}
