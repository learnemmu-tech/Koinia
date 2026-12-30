import "server-only";

import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { db } from "@/db";
import {
  churches,
  organizations,
  securityEventReviews,
  securityEvents,
  users,
} from "@/db/schema";
import { isPostgresUuid } from "@/lib/postgres/uuid";

import type { SecurityDashboardViewer } from "./dashboard-access";
import { redactDashboardMetadata } from "./dashboard-redact";
import {
  BILLING_ADMIN_SECURITY_EVENT_TYPE_SET,
  BILLING_ADMIN_SECURITY_EVENT_TYPES,
  CHURCH_ADMIN_SECURITY_EVENT_TYPE_SET,
  CHURCH_ADMIN_SECURITY_EVENT_TYPES,
  CHURCH_ADMIN_SUBSCRIPTION_EVENT_TYPE_SET,
  CHURCH_ADMIN_SUBSCRIPTION_EVENT_TYPES,
  SECURITY_DASHBOARD_MAX_PAGE,
  SECURITY_DASHBOARD_MAX_SEARCH,
  SECURITY_DASHBOARD_PAGE_SIZE,
} from "./dashboard-scope";
import {
  SECURITY_EVENT_CATEGORIES,
  SECURITY_EVENT_OUTCOMES,
  SECURITY_EVENT_SEVERITIES,
  SECURITY_EVENT_TYPE_PATTERN,
} from "./event-types";
import { inspectSecurityNotificationDeadLetters } from "./notification-worker";

export type SecurityDashboardFilters = {
  q?: string;
  severity?: string;
  category?: string;
  eventType?: string;
  outcome?: string;
  organizationId?: string;
  churchId?: string;
  from?: string;
  to?: string;
  page?: number;
};

export type SecurityDashboardListItem = {
  id: string;
  eventType: string;
  category: string;
  severity: string;
  outcome: string;
  actorKind: string;
  actorRole: string | null;
  systemActor: string | null;
  organizationId: string | null;
  organizationName: string | null;
  churchId: string | null;
  churchName: string | null;
  correlationId: string;
  createdAt: Date;
  acknowledged: boolean;
};

export type SecurityDashboardDetail = SecurityDashboardListItem & {
  actorUserId: string | null;
  actorName: string | null;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
  webhookProvider: string | null;
  webhookSignatureValid: boolean | null;
  ipAddress: string | null;
  reviewedAt: Date | null;
};

export type SecurityDashboardListResult = {
  items: SecurityDashboardListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

function clampPage(page: number | undefined): number {
  if (!Number.isFinite(page) || !page || page < 1) return 1;
  return Math.min(Math.floor(page), SECURITY_DASHBOARD_MAX_PAGE);
}

function parseDateBound(value: string | undefined, endOfDay: boolean): Date | null {
  const trimmed = value?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const date = new Date(`${trimmed}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function sanitizeSearch(value: string | undefined): string {
  return (value ?? "")
    .trim()
    .slice(0, SECURITY_DASHBOARD_MAX_SEARCH)
    .replace(/[%_]/g, "");
}

async function singleChurchOrganizationIds(
  organizationIds: string[]
): Promise<Set<string>> {
  if (organizationIds.length === 0) return new Set();
  const rows = await db
    .select({
      organizationId: churches.organizationId,
      churchCount: count(churches.id),
    })
    .from(churches)
    .where(inArray(churches.organizationId, organizationIds))
    .groupBy(churches.organizationId);
  return new Set(
    rows
      .filter((row) => Number(row.churchCount) === 1)
      .map((row) => row.organizationId)
  );
}

async function churchAdminScopeSql(
  viewer: SecurityDashboardViewer,
  churchIdFilter: string | null
): Promise<SQL | undefined> {
  const churchIds = churchIdFilter
    ? viewer.churchIds.filter((id) => id === churchIdFilter)
    : viewer.churchIds;
  if (churchIds.length === 0) return sql`false`;

  const churchRows = await db
    .select({
      id: churches.id,
      organizationId: churches.organizationId,
    })
    .from(churches)
    .where(inArray(churches.id, churchIds));
  const orgIds = [...new Set(churchRows.map((row) => row.organizationId))];
  const singleChurchOrgs = await singleChurchOrganizationIds(orgIds);
  const singleChurchOrgIds = orgIds.filter((id) => singleChurchOrgs.has(id));

  const donationScope = and(
    inArray(securityEvents.churchId, churchIds),
    inArray(securityEvents.eventType, [...CHURCH_ADMIN_SECURITY_EVENT_TYPES])
  );
  const subscriptionWithChurch = and(
    inArray(securityEvents.churchId, churchIds),
    inArray(securityEvents.eventType, [...CHURCH_ADMIN_SUBSCRIPTION_EVENT_TYPES])
  );
  const subscriptionSingleChurch =
    singleChurchOrgIds.length > 0
      ? and(
          isNull(securityEvents.churchId),
          inArray(securityEvents.organizationId, singleChurchOrgIds),
          inArray(securityEvents.eventType, [
            ...CHURCH_ADMIN_SUBSCRIPTION_EVENT_TYPES,
          ])
        )
      : undefined;

  return or(donationScope, subscriptionWithChurch, subscriptionSingleChurch);
}

async function scopeSql(
  viewer: SecurityDashboardViewer,
  filters: SecurityDashboardFilters
): Promise<SQL | undefined> {
  if (viewer.audience === "super_admin") {
    const parts: SQL[] = [];
    if (filters.organizationId && isPostgresUuid(filters.organizationId)) {
      parts.push(eq(securityEvents.organizationId, filters.organizationId));
    }
    if (filters.churchId && isPostgresUuid(filters.churchId)) {
      parts.push(eq(securityEvents.churchId, filters.churchId));
    }
    return parts.length > 0 ? and(...parts) : undefined;
  }

  if (viewer.audience === "billing_admin") {
    if (!viewer.organizationId) return sql`false`;
    return and(
      eq(securityEvents.organizationId, viewer.organizationId),
      inArray(securityEvents.eventType, [...BILLING_ADMIN_SECURITY_EVENT_TYPES])
    );
  }

  const requestedChurch =
    filters.churchId && viewer.churchIds.includes(filters.churchId)
      ? filters.churchId
      : null;
  if (filters.churchId && !requestedChurch) return sql`false`;
  return churchAdminScopeSql(viewer, requestedChurch);
}

function filterSql(filters: SecurityDashboardFilters): SQL[] {
  const parts: SQL[] = [];
  if (
    filters.severity &&
    (SECURITY_EVENT_SEVERITIES as readonly string[]).includes(filters.severity)
  ) {
    parts.push(eq(securityEvents.severity, filters.severity));
  }
  if (
    filters.category &&
    (SECURITY_EVENT_CATEGORIES as readonly string[]).includes(filters.category)
  ) {
    parts.push(eq(securityEvents.category, filters.category));
  }
  if (
    filters.outcome &&
    (SECURITY_EVENT_OUTCOMES as readonly string[]).includes(filters.outcome)
  ) {
    parts.push(eq(securityEvents.outcome, filters.outcome));
  }
  if (
    filters.eventType &&
    SECURITY_EVENT_TYPE_PATTERN.test(filters.eventType.trim())
  ) {
    parts.push(eq(securityEvents.eventType, filters.eventType.trim()));
  }
  const from = parseDateBound(filters.from, false);
  const to = parseDateBound(filters.to, true);
  if (from) parts.push(gte(securityEvents.createdAt, from));
  if (to) parts.push(lte(securityEvents.createdAt, to));
  const q = sanitizeSearch(filters.q);
  if (q) {
    if (isPostgresUuid(q)) {
      parts.push(
        or(
          eq(securityEvents.id, q),
          eq(securityEvents.correlationId, q),
          eq(securityEvents.entityId, q)
        )!
      );
    } else {
      parts.push(
        or(
          eq(securityEvents.correlationId, q),
          eq(securityEvents.entityId, q),
          eq(securityEvents.eventType, q)
        )!
      );
    }
  }
  return parts;
}

async function tenantNames(rows: Array<{ organizationId: string | null; churchId: string | null }>) {
  const organizationIds = [
    ...new Set(rows.map((row) => row.organizationId).filter((id): id is string => Boolean(id))),
  ];
  const churchIds = [
    ...new Set(rows.map((row) => row.churchId).filter((id): id is string => Boolean(id))),
  ];
  const [orgRows, churchRows] = await Promise.all([
    organizationIds.length
      ? db
          .select({ id: organizations.id, name: organizations.name })
          .from(organizations)
          .where(inArray(organizations.id, organizationIds))
      : Promise.resolve([]),
    churchIds.length
      ? db
          .select({ id: churches.id, name: churches.name })
          .from(churches)
          .where(inArray(churches.id, churchIds))
      : Promise.resolve([]),
  ]);
  return {
    organizations: new Map(orgRows.map((row) => [row.id, row.name])),
    churches: new Map(churchRows.map((row) => [row.id, row.name])),
  };
}

export async function listSecurityDashboardEvents(
  viewer: SecurityDashboardViewer,
  filters: SecurityDashboardFilters
): Promise<SecurityDashboardListResult> {
  const page = clampPage(filters.page);
  const pageSize = SECURITY_DASHBOARD_PAGE_SIZE;
  const scope = await scopeSql(viewer, filters);
  const where = and(scope, ...filterSql(filters));

  const [totalRow] = await db
    .select({ total: count() })
    .from(securityEvents)
    .where(where);
  const total = Number(totalRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  const rows = await db
    .select({
      id: securityEvents.id,
      eventType: securityEvents.eventType,
      category: securityEvents.category,
      severity: securityEvents.severity,
      outcome: securityEvents.outcome,
      actorKind: securityEvents.actorKind,
      actorRole: securityEvents.actorRole,
      systemActor: securityEvents.systemActor,
      organizationId: securityEvents.organizationId,
      churchId: securityEvents.churchId,
      correlationId: securityEvents.correlationId,
      createdAt: securityEvents.createdAt,
      reviewId: securityEventReviews.id,
    })
    .from(securityEvents)
    .leftJoin(
      securityEventReviews,
      and(
        eq(securityEventReviews.securityEventId, securityEvents.id),
        eq(securityEventReviews.reviewerUserId, viewer.userId),
        eq(securityEventReviews.audience, viewer.audience)
      )
    )
    .where(where)
    .orderBy(desc(securityEvents.createdAt), desc(securityEvents.id))
    .limit(pageSize)
    .offset((safePage - 1) * pageSize);

  const names = await tenantNames(rows);
  return {
    items: rows.map((row) => ({
      id: row.id,
      eventType: row.eventType,
      category: row.category,
      severity: row.severity,
      outcome: row.outcome,
      actorKind: row.actorKind,
      actorRole: row.actorRole,
      systemActor: row.systemActor,
      organizationId: row.organizationId,
      organizationName: row.organizationId
        ? (names.organizations.get(row.organizationId) ?? null)
        : null,
      churchId: row.churchId,
      churchName: row.churchId ? (names.churches.get(row.churchId) ?? null) : null,
      correlationId: row.correlationId,
      createdAt: row.createdAt,
      acknowledged: Boolean(row.reviewId),
    })),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
}

async function eventVisibleToViewer(
  viewer: SecurityDashboardViewer,
  event: typeof securityEvents.$inferSelect
): Promise<boolean> {
  if (viewer.audience === "super_admin") return true;

  if (viewer.audience === "billing_admin") {
    return (
      Boolean(viewer.organizationId) &&
      event.organizationId === viewer.organizationId &&
      BILLING_ADMIN_SECURITY_EVENT_TYPE_SET.has(event.eventType)
    );
  }

  if (CHURCH_ADMIN_SECURITY_EVENT_TYPE_SET.has(event.eventType)) {
    return Boolean(event.churchId && viewer.churchIds.includes(event.churchId));
  }
  if (!CHURCH_ADMIN_SUBSCRIPTION_EVENT_TYPE_SET.has(event.eventType)) {
    return false;
  }
  if (event.churchId) return viewer.churchIds.includes(event.churchId);
  if (!event.organizationId) return false;
  const churchRows = await db
    .select({ id: churches.id, organizationId: churches.organizationId })
    .from(churches)
    .where(inArray(churches.id, viewer.churchIds));
  const matching = churchRows.filter(
    (row) => row.organizationId === event.organizationId
  );
  if (matching.length === 0) return false;
  const single = await singleChurchOrganizationIds([event.organizationId]);
  return single.has(event.organizationId);
}

export async function getSecurityDashboardEvent(
  viewer: SecurityDashboardViewer,
  eventId: string
): Promise<SecurityDashboardDetail | null> {
  if (!isPostgresUuid(eventId)) return null;
  const [event] = await db
    .select()
    .from(securityEvents)
    .where(eq(securityEvents.id, eventId))
    .limit(1);
  if (!event) return null;
  if (!(await eventVisibleToViewer(viewer, event))) return null;

  const [review] = await db
    .select({
      reviewedAt: securityEventReviews.reviewedAt,
    })
    .from(securityEventReviews)
    .where(
      and(
        eq(securityEventReviews.securityEventId, event.id),
        eq(securityEventReviews.reviewerUserId, viewer.userId),
        eq(securityEventReviews.audience, viewer.audience)
      )
    )
    .limit(1);

  const names = await tenantNames([event]);
  let actorName: string | null = null;
  if (event.actorUserId && viewer.audience === "super_admin") {
    const [actor] = await db
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(eq(users.id, event.actorUserId))
      .limit(1);
    actorName = actor
      ? `${actor.firstName} ${actor.lastName}`.trim() || null
      : null;
  }

  return {
    id: event.id,
    eventType: event.eventType,
    category: event.category,
    severity: event.severity,
    outcome: event.outcome,
    actorKind: event.actorKind,
    actorRole: event.actorRole,
    actorUserId: viewer.audience === "super_admin" ? event.actorUserId : null,
    actorName,
    systemActor: event.systemActor,
    organizationId: event.organizationId,
    organizationName: event.organizationId
      ? (names.organizations.get(event.organizationId) ?? null)
      : null,
    churchId: event.churchId,
    churchName: event.churchId ? (names.churches.get(event.churchId) ?? null) : null,
    entityType: event.entityType,
    entityId: event.entityId,
    correlationId: event.correlationId,
    metadata: redactDashboardMetadata({
      metadata: event.metadata,
      audience: viewer.audience,
      eventType: event.eventType,
    }),
    webhookProvider:
      viewer.audience === "super_admin" ? event.webhookProvider : null,
    webhookSignatureValid:
      viewer.audience === "super_admin" ? event.webhookSignatureValid : null,
    ipAddress: viewer.audience === "super_admin" ? event.ipAddress : null,
    createdAt: event.createdAt,
    acknowledged: Boolean(review),
    reviewedAt: review?.reviewedAt ?? null,
  };
}

export async function acknowledgeSecurityDashboardEvent(
  viewer: SecurityDashboardViewer,
  eventId: string
): Promise<boolean> {
  const event = await getSecurityDashboardEvent(viewer, eventId);
  if (!event) return false;
  await db
    .insert(securityEventReviews)
    .values({
      securityEventId: event.id,
      reviewerUserId: viewer.userId,
      audience: viewer.audience,
      organizationId: event.organizationId,
      churchId: event.churchId,
      status: "acknowledged",
      reviewedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [
        securityEventReviews.securityEventId,
        securityEventReviews.reviewerUserId,
        securityEventReviews.audience,
      ],
      set: {
        status: "acknowledged",
        reviewedAt: new Date(),
      },
    });
  return true;
}

export async function getSuperAdminSecurityOperations() {
  return inspectSecurityNotificationDeadLetters({ limit: 10 });
}
