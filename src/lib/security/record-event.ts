import "server-only";

import { createHash } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  churchMemberships,
  churches,
  organizationMemberships,
  organizations,
  securityEvents,
  users,
} from "@/db/schema";
import { isPostgresUuid } from "@/lib/postgres/uuid";
import { enqueueSecurityNotifications } from "./notification-outbox";

import {
  assertCorrelationId,
  assertOptionalSha256,
  assertSecurityEventCategory,
  assertSecurityEventOutcome,
  assertSecurityEventSeverity,
  assertSecurityEventType,
  isSecuritySystemActor,
  SecurityEventError,
  type SecurityEventCategory,
  type SecurityEventOutcome,
  type SecurityEventSeverity,
  type SecuritySystemActor,
} from "./event-types";
import { parseClientIp } from "./client-ip";
import { redactSecurityMetadata } from "./mask";
import {
  clerkIdFromSession,
  createCorrelationId,
  type SecurityRequestContext,
} from "./request-context";

export type SecurityEventActorInput =
  | { source: "session" }
  | { source: "authenticated"; clerkId: string }
  | { source: "system"; systemActor: SecuritySystemActor }
  | { source: "anonymous" };

export type SecurityEventInput = {
  eventType: string;
  category: SecurityEventCategory;
  severity: SecurityEventSeverity;
  outcome: SecurityEventOutcome;
  actor: SecurityEventActorInput;
  organizationId?: string | null;
  churchId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  beforeHash?: string | null;
  afterHash?: string | null;
  webhook?: {
    provider: string;
    eventId?: string | null;
    signatureValid?: boolean | null;
  } | null;
  context?: Partial<SecurityRequestContext> | null;
};

export type SecurityEventWriter = Pick<typeof db, "insert" | "select" | "execute">;

export type RecordedSecurityEvent = {
  id: string;
  correlationId: string;
};

function optionalText(value: string | null | undefined, max: number): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function optionalUuid(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  if (!isPostgresUuid(trimmed)) {
    throw new SecurityEventError("Invalid tenant identifier.");
  }
  return trimmed;
}

function optionalIp(value: string | null | undefined): string | null {
  return parseClientIp(value);
}

async function resolveTenantScope(
  executor: SecurityEventWriter,
  organizationId: string | null,
  churchId: string | null
): Promise<{ organizationId: string | null; churchId: string | null }> {
  if (churchId && !isPostgresUuid(churchId)) {
    throw new SecurityEventError("Invalid church ID.");
  }
  if (organizationId && !isPostgresUuid(organizationId)) {
    throw new SecurityEventError("Invalid organization ID.");
  }

  if (churchId) {
    const [church] = await executor
      .select({
        id: churches.id,
        organizationId: churches.organizationId,
      })
      .from(churches)
      .where(eq(churches.id, churchId))
      .limit(1);
    if (!church) {
      throw new SecurityEventError("Church was not found for this security event.");
    }
    if (organizationId && organizationId !== church.organizationId) {
      throw new SecurityEventError(
        "Church and organization do not match for this security event."
      );
    }
    return { organizationId: church.organizationId, churchId: church.id };
  }

  if (organizationId) {
    const [organization] = await executor
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    if (!organization) {
      throw new SecurityEventError(
        "Organization was not found for this security event."
      );
    }
    return { organizationId: organization.id, churchId: null };
  }

  return { organizationId: null, churchId: null };
}

async function resolveActorRole(
  executor: SecurityEventWriter,
  userId: string,
  platformRole: string,
  organizationId: string | null,
  churchId: string | null
): Promise<string> {
  if (platformRole === "super_admin") return "super_admin";
  if (organizationId) {
    const [orgMembership] = await executor
      .select({
        role: organizationMemberships.role,
        status: organizationMemberships.status,
      })
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.userId, userId),
          eq(organizationMemberships.organizationId, organizationId)
        )
      )
      .limit(1);
    if (orgMembership?.status === "active") return orgMembership.role;
  }
  if (churchId) {
    const [churchMembership] = await executor
      .select({
        role: churchMemberships.role,
        status: churchMemberships.status,
      })
      .from(churchMemberships)
      .where(
        and(
          eq(churchMemberships.userId, userId),
          eq(churchMemberships.churchId, churchId)
        )
      )
      .limit(1);
    if (churchMembership?.status === "active") return churchMembership.role;
  }
  return platformRole === "admin" ? "admin" : "user";
}

async function resolveActor(
  executor: SecurityEventWriter,
  actor: SecurityEventActorInput,
  context: SecurityRequestContext,
  organizationId: string | null,
  churchId: string | null
): Promise<{
  actorKind: "user" | "system" | "anonymous";
  actorUserId: string | null;
  actorRole: string | null;
  systemActor: string | null;
}> {
  if (actor.source === "system") {
    if (!isSecuritySystemActor(actor.systemActor)) {
      throw new SecurityEventError("Invalid system actor.");
    }
    return {
      actorKind: "system",
      actorUserId: null,
      actorRole: "system",
      systemActor: actor.systemActor,
    };
  }

  if (actor.source === "anonymous") {
    return {
      actorKind: "anonymous",
      actorUserId: null,
      actorRole: null,
      systemActor: null,
    };
  }

  const sessionId = await clerkIdFromSession();
  const clerkId =
    actor.source === "authenticated" ? actor.clerkId.trim() : sessionId;
  if (actor.source === "authenticated" && sessionId && sessionId !== clerkId) {
    throw new SecurityEventError(
      "Authenticated actor does not match the signed-in session."
    );
  }
  if (!clerkId) {
    throw new SecurityEventError(
      "Authenticated security events require a signed-in Clerk session."
    );
  }

  const [appUser] = await executor
    .select({
      id: users.id,
      platformRole: users.platformRole,
    })
    .from(users)
    .where(eq(users.clerkId, clerkId))
    .limit(1);
  if (!appUser) {
    throw new SecurityEventError(
      "Authenticated security events require an application user."
    );
  }

  return {
    actorKind: "user",
    actorUserId: appUser.id,
    actorRole: await resolveActorRole(
      executor,
      appUser.id,
      appUser.platformRole,
      organizationId,
      churchId
    ),
    systemActor: null,
  };
}

function resolveContext(
  input: SecurityEventInput
): SecurityRequestContext {
  const provided = input.context ?? {};
  const correlationId = provided.correlationId
    ? assertCorrelationId(provided.correlationId)
    : createCorrelationId();
  return {
    clerkId: null,
    correlationId,
    ipAddress: optionalIp(provided.ipAddress),
    userAgent: optionalText(provided.userAgent, 512),
    occurredAt: provided.occurredAt ?? new Date(),
  };
}

export function hashSecuritySnapshot(value: unknown): string {
  const redacted = redactSecurityMetadata(
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : { value }
  );
  return createHash("sha256").update(JSON.stringify(redacted)).digest("hex");
}

async function enqueueNotificationsWithoutLosingEvent(
  executor: SecurityEventWriter,
  event: {
    id: string;
    eventType: string;
    severity: string;
    organizationId?: string | null;
    churchId?: string | null;
  }
) {
  try {
    await executor.execute(sql`SAVEPOINT security_notification_outbox`);
  } catch {
    try {
      await enqueueSecurityNotifications(executor, event);
    } catch (error) {
      console.error("[security-event] notification enqueue failed", {
        eventId: event.id,
        message: error instanceof Error ? error.message : "unknown",
      });
    }
    return;
  }

  try {
    await enqueueSecurityNotifications(executor, event);
    await executor.execute(sql`RELEASE SAVEPOINT security_notification_outbox`);
  } catch (error) {
    try {
      await executor.execute(sql`ROLLBACK TO SAVEPOINT security_notification_outbox`);
    } catch (rollbackError) {
      console.error("[security-event] notification savepoint rollback failed", {
        eventId: event.id,
        message: rollbackError instanceof Error ? rollbackError.message : "unknown",
      });
    }
    console.error("[security-event] notification enqueue failed", {
      eventId: event.id,
      message: error instanceof Error ? error.message : "unknown",
    });
  }
}

async function recordSecurityEventInExecutor(
  executor: SecurityEventWriter,
  input: SecurityEventInput
): Promise<RecordedSecurityEvent> {
  try {
    const eventType = assertSecurityEventType(input.eventType);
    const category = assertSecurityEventCategory(input.category);
    const severity = assertSecurityEventSeverity(input.severity);
    const outcome = assertSecurityEventOutcome(input.outcome);
    const context = resolveContext(input);
    const tenant = await resolveTenantScope(
      executor,
      optionalUuid(input.organizationId),
      optionalUuid(input.churchId)
    );
    const actor = await resolveActor(
      executor,
      input.actor,
      context,
      tenant.organizationId,
      tenant.churchId
    );
    const metadata = redactSecurityMetadata(input.metadata ?? {});
    const webhookProvider = optionalText(input.webhook?.provider, 64);
    const webhookEventId = optionalText(input.webhook?.eventId, 128);

    const [row] = await executor
      .insert(securityEvents)
      .values({
        eventType,
        category,
        severity,
        outcome,
        actorKind: actor.actorKind,
        actorUserId: actor.actorUserId,
        actorRole: actor.actorRole,
        systemActor: actor.systemActor,
        organizationId: tenant.organizationId,
        churchId: tenant.churchId,
        entityType: optionalText(input.entityType, 64),
        entityId: optionalText(input.entityId, 128),
        correlationId: context.correlationId,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
        metadata,
        beforeHash: assertOptionalSha256(input.beforeHash, "before hash"),
        afterHash: assertOptionalSha256(input.afterHash, "after hash"),
        webhookProvider,
        webhookEventId,
        webhookSignatureValid:
          typeof input.webhook?.signatureValid === "boolean"
            ? input.webhook.signatureValid
            : null,
        createdAt: context.occurredAt,
      })
      .returning({ id: securityEvents.id });

    if (!row) {
      throw new SecurityEventError("Security event could not be recorded.");
    }
    await enqueueNotificationsWithoutLosingEvent(executor, {
      id: row.id,
      eventType,
      severity,
      organizationId: tenant.organizationId,
      churchId: tenant.churchId,
    });
    return { id: row.id, correlationId: context.correlationId };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Security event recording failed.";
    console.error("[security-event] record failed", { message });
    throw error instanceof SecurityEventError
      ? error
      : new SecurityEventError("Security event recording failed.");
  }
}

export async function recordSecurityEvent(
  executor: SecurityEventWriter,
  input: SecurityEventInput
): Promise<RecordedSecurityEvent> {
  if (executor === db) {
    return db.transaction((tx) => recordSecurityEventInExecutor(tx, input));
  }
  return recordSecurityEventInExecutor(executor, input);
}

export async function recordSecurityEventBestEffort(
  executor: SecurityEventWriter,
  input: SecurityEventInput
): Promise<RecordedSecurityEvent | null> {
  try {
    return await recordSecurityEvent(executor, input);
  } catch (error) {
    console.error("[security-event] best-effort record failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return null;
  }
}
