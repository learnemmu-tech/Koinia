import "server-only";

import { and, desc, eq, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { churches, eventInvitations, events } from "@/db/schema";
import { mapEvent } from "@/lib/postgres/mappers";
import { isPostgresUuid } from "@/lib/postgres/uuid";
import { userCanManageChurch } from "@/lib/postgres/session";
import type {
  EventInvitationStatus,
  EventInvitationView,
} from "@/types/event-invitation";

export type { EventInvitationStatus, EventInvitationView };

export async function churchHasAcceptedEventInvitation(
  churchId: string,
  eventId: string
): Promise<boolean> {
  if (!isPostgresUuid(churchId) || !isPostgresUuid(eventId)) return false;
  const [row] = await db
    .select({ id: eventInvitations.id })
    .from(eventInvitations)
    .where(
      and(
        eq(eventInvitations.receivingChurchId, churchId),
        eq(eventInvitations.eventId, eventId),
        eq(eventInvitations.status, "accepted")
      )
    )
    .limit(1);
  return Boolean(row);
}

export async function syncEventInvitations(eventId: string): Promise<void> {
  if (!isPostgresUuid(eventId)) return;
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  if (!event?.churchId || !event.inviteOtherChurches) return;

  const recipients = await db
    .select({
      id: churches.id,
      organizationId: churches.organizationId,
      name: churches.name,
    })
    .from(churches)
    .where(and(eq(churches.isActive, true), ne(churches.id, event.churchId)));

  if (recipients.length === 0) return;

  await db
    .insert(eventInvitations)
    .values(
      recipients.map((church) => ({
        eventId: event.id,
        invitingChurchId: event.churchId!,
        receivingChurchId: church.id,
        receivingOrganizationId: church.organizationId,
        status: "pending" as const,
      }))
    )
    .onConflictDoNothing({
      target: [eventInvitations.eventId, eventInvitations.receivingChurchId],
    });

  if (event.status !== "published") return;

  const pendingUnnotified = await db
    .select({
      id: eventInvitations.id,
      receivingChurchId: eventInvitations.receivingChurchId,
      receivingOrganizationId: eventInvitations.receivingOrganizationId,
    })
    .from(eventInvitations)
    .where(
      and(
        eq(eventInvitations.eventId, event.id),
        eq(eventInvitations.status, "pending"),
        sql`${eventInvitations.notifiedAt} is null`
      )
    );

  if (pendingUnnotified.length === 0) return;

  const { createUserNotifications, listChurchAdminAppUsers } = await import(
    "@/lib/postgres/features"
  );

  const ownerName =
    (
      await db
        .select({ name: churches.name })
        .from(churches)
        .where(eq(churches.id, event.churchId))
        .limit(1)
    )[0]?.name ?? "A FaithSouls church";

  const when = [event.eventDate, event.eventTime].filter(Boolean).join(" ");
  const venue = event.location?.trim() || "See event details";
  const summary = event.description.trim().slice(0, 180);

  await Promise.all(
    pendingUnnotified.map(async (invite) => {
      const admins = await listChurchAdminAppUsers(
        invite.receivingChurchId,
        invite.receivingOrganizationId
      );
      if (admins.length === 0) return;
      await createUserNotifications({
        userIds: admins.map((admin) => admin.userId),
        type: "event_invitation",
        churchId: invite.receivingChurchId,
        organizationId: invite.receivingOrganizationId,
        title: "Event invitation",
        message: `${ownerName} invited your church to “${event.title}” on ${when}. ${venue}. ${summary}`.trim(),
        contentTitle: event.title,
        contentId: invite.id,
        image: event.bannerImage ?? undefined,
      });
      await db
        .update(eventInvitations)
        .set({ notifiedAt: new Date() })
        .where(eq(eventInvitations.id, invite.id));
    })
  );
}

export async function listPendingEventInvitationsForChurch(
  churchId: string
): Promise<EventInvitationView[]> {
  if (!isPostgresUuid(churchId)) return [];
  const rows = await db
    .select({
      invitation: eventInvitations,
      event: events,
      invitingName: churches.name,
    })
    .from(eventInvitations)
    .innerJoin(events, eq(events.id, eventInvitations.eventId))
    .innerJoin(churches, eq(churches.id, eventInvitations.invitingChurchId))
    .where(
      and(
        eq(eventInvitations.receivingChurchId, churchId),
        eq(eventInvitations.status, "pending")
      )
    )
    .orderBy(desc(eventInvitations.createdAt));

  return rows.map((row) => ({
    id: row.invitation.id,
    eventId: row.invitation.eventId,
    invitingChurchId: row.invitation.invitingChurchId,
    invitingChurchName: row.invitingName,
    receivingChurchId: row.invitation.receivingChurchId,
    status: row.invitation.status,
    createdAt: row.invitation.createdAt.toISOString(),
    event: mapEvent(row.event),
  }));
}

export async function respondToEventInvitation(input: {
  invitationId: string;
  decision: "accepted" | "rejected";
  clerkUserId: string;
  clerkEmail?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  if (!isPostgresUuid(input.invitationId)) {
    return { ok: false, error: "Invitation not found.", status: 404 };
  }

  const result = await db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(eventInvitations)
      .where(eq(eventInvitations.id, input.invitationId))
      .limit(1);
    if (!invite) return { ok: false as const, error: "Invitation not found.", status: 404 };

    const allowed = await userCanManageChurch(
      input.clerkUserId,
      input.clerkEmail ?? undefined,
      invite.receivingChurchId
    );
    if (!allowed) {
      return { ok: false as const, error: "Forbidden", status: 403 };
    }

    if (invite.status !== "pending") {
      return { ok: false as const, error: "This invitation has already been decided.", status: 409 };
    }

    const { getAppUserByClerkId } = await import("@/lib/postgres/app-user");
    const actor = await getAppUserByClerkId(input.clerkUserId);

    const updated = await tx
      .update(eventInvitations)
      .set({
        status: input.decision,
        decidedAt: new Date(),
        decidedBy: actor?.id ?? null,
      })
      .where(
        and(
          eq(eventInvitations.id, invite.id),
          eq(eventInvitations.status, "pending")
        )
      )
      .returning({ id: eventInvitations.id });

    if (updated.length === 0) {
      return { ok: false as const, error: "This invitation has already been decided.", status: 409 };
    }

    return { ok: true as const };
  });

  return result;
}

export function eventInvitationExistsSql(churchId: string) {
  return sql`exists (select 1 from ${eventInvitations} where ${eventInvitations.eventId} = ${events.id} and ${eventInvitations.receivingChurchId} = ${churchId} and ${eventInvitations.status} = 'accepted')`;
}
