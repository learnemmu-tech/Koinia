import "server-only";

import { and, eq, gte, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { churches, organizations, securityEvents } from "@/db/schema";

import {
  anomalyGroupKey,
  anomalyThresholdReached,
  readAnomalyRuleOverrides,
  type AnomalyRule,
} from "./anomaly-rules";
import { expireAbandonedFinancialChanges } from "./financial-change";
import { recordSecurityEventBestEffort } from "./record-event";

type GroupRow = {
  actorUserId: string | null;
  churchId: string | null;
  organizationId: string | null;
  count: number;
  correlationIds: string[];
};

async function groupedCounts(rule: AnomalyRule, since: Date): Promise<GroupRow[]> {
  const conditions = [
    gte(securityEvents.createdAt, since),
    inArray(securityEvents.eventType, [...rule.eventTypes]),
  ];
  if (rule.outcomes?.length) {
    conditions.push(inArray(securityEvents.outcome, [...rule.outcomes]));
  }

  if (rule.groupBy === "global") {
    const [row] = await db
      .select({
        count: sql<number>`count(*)::int`,
        correlationIds: sql<string[]>`array_agg(${securityEvents.correlationId})`,
      })
      .from(securityEvents)
      .where(and(...conditions));
    return [
      {
        actorUserId: null,
        churchId: null,
        organizationId: null,
        count: Number(row?.count ?? 0),
        correlationIds: (row?.correlationIds ?? []).slice(0, 8),
      },
    ];
  }

  const groupColumn =
    rule.groupBy === "actor"
      ? securityEvents.actorUserId
      : rule.groupBy === "church"
        ? securityEvents.churchId
        : securityEvents.organizationId;

  const rows = await db
    .select({
      groupId: groupColumn,
      count: sql<number>`count(*)::int`,
      correlationIds: sql<string[]>`array_agg(${securityEvents.correlationId})`,
    })
    .from(securityEvents)
    .where(and(...conditions))
    .groupBy(groupColumn);

  return rows.map((row) => ({
    actorUserId: rule.groupBy === "actor" ? row.groupId : null,
    churchId: rule.groupBy === "church" ? row.groupId : null,
    organizationId: rule.groupBy === "organization" ? row.groupId : null,
    count: Number(row.count),
    correlationIds: (row.correlationIds ?? []).slice(0, 8),
  }));
}

async function alreadyRecorded(groupKey: string, since: Date) {
  const [row] = await db
    .select({ id: securityEvents.id })
    .from(securityEvents)
    .where(
      and(
        eq(securityEvents.eventType, "security.anomaly.detected"),
        gte(securityEvents.createdAt, since),
        sql`${securityEvents.metadata} ->> 'groupKey' = ${groupKey}`
      )
    )
    .limit(1);
  return Boolean(row);
}

export async function detectSecurityAnomalies(now = new Date()) {
  await expireAbandonedFinancialChanges(now);
  const rules = readAnomalyRuleOverrides();
  let detected = 0;

  for (const rule of rules) {
    const since = new Date(now.getTime() - rule.windowMinutes * 60_000);
    const groups = await groupedCounts(rule, since);
    for (const group of groups) {
      if (rule.groupBy !== "global" && !group.actorUserId && !group.churchId && !group.organizationId) {
        continue;
      }
      if (!anomalyThresholdReached(group.count, rule.threshold)) continue;
      if (group.churchId) {
        const [church] = await db
          .select({ id: churches.id })
          .from(churches)
          .where(eq(churches.id, group.churchId))
          .limit(1);
        if (!church) continue;
      }
      if (group.organizationId) {
        const [organization] = await db
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.id, group.organizationId))
          .limit(1);
        if (!organization) continue;
      }
      const groupKey = anomalyGroupKey({
        ruleId: rule.id,
        actorUserId: group.actorUserId,
        churchId: group.churchId,
        organizationId: group.organizationId,
      });
      if (await alreadyRecorded(groupKey, since)) continue;
      const recorded = await recordSecurityEventBestEffort(db, {
        eventType: "security.anomaly.detected",
        category: "admin",
        severity: rule.severity,
        outcome: "detected",
        actor: { source: "system", systemActor: "system.cron" },
        organizationId: group.organizationId,
        churchId: group.churchId,
        entityType: "anomaly_rule",
        entityId: rule.id,
        metadata: {
          ruleId: rule.id,
          description: rule.description,
          groupKey,
          count: group.count,
          threshold: rule.threshold,
          windowMinutes: rule.windowMinutes,
          correlationIds: group.correlationIds,
        },
      });
      if (recorded) detected += 1;
    }
  }

  return { detected, rules: rules.length };
}
