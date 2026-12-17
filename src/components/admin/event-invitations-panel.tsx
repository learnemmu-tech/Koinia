"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useFirebaseAuth } from "@/context/firebase-auth-context";
import type { EventInvitationView } from "@/types/event-invitation";

type EventInvitationsPanelProps = {
  churchId: string;
  highlightId?: string | null;
};

export function EventInvitationsPanel({
  churchId,
  highlightId,
}: EventInvitationsPanelProps) {
  const t = useTranslations("events");
  const { user } = useFirebaseAuth();
  const [invitations, setInvitations] = useState<EventInvitationView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!churchId || !user) {
      setInvitations([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const response = await fetch(
        `/api/event-invitations?churchId=${encodeURIComponent(churchId)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!response.ok) {
        setInvitations([]);
        return;
      }
      const data = (await response.json()) as { invitations?: EventInvitationView[] };
      setInvitations(data.invitations ?? []);
    } catch {
      setInvitations([]);
    } finally {
      setLoading(false);
    }
  }, [churchId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function respond(invitationId: string, decision: "accepted" | "rejected") {
    if (!user) return;
    setBusyId(invitationId);
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/event-invitations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ invitationId, decision }),
      });
      if (!response.ok) {
        toast.error(t("invitationActionFailed"));
        return;
      }
      toast.success(
        decision === "accepted" ? t("acceptedSuccess") : t("rejectedSuccess")
      );
      setInvitations((current) => current.filter((item) => item.id !== invitationId));
    } catch {
      toast.error(t("invitationActionFailed"));
    } finally {
      setBusyId(null);
    }
  }

  if (loading || invitations.length === 0) {
    if (!loading && invitations.length === 0) return null;
    return null;
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-4">
      <h3 className="text-sm font-semibold">{t("invitationsTitle")}</h3>
      <ul className="space-y-3">
        {invitations.map((invite) => {
          const event = invite.event;
          const highlighted = highlightId === invite.id;
          return (
            <li
              key={invite.id}
              id={`event-invitation-${invite.id}`}
              className={`rounded-xl border p-3 ${
                highlighted ? "border-primary/50 bg-primary/5" : "border-border/50"
              }`}
            >
              <p className="font-medium">{event?.title ?? "Event"}</p>
              <p className="text-sm text-muted-foreground">
                {t("invitationsFrom", { church: invite.invitingChurchName })}
              </p>
              {event ?
                <p className="mt-1 text-sm text-muted-foreground">
                  {[event.eventDate, event.eventTime, event.location]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              : null}
              {event?.description ?
                <p className="mt-2 line-clamp-3 text-sm">{event.description}</p>
              : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={busyId === invite.id}
                  onClick={() => void respond(invite.id, "accepted")}
                >
                  {t("acceptInvitation")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId === invite.id}
                  onClick={() => void respond(invite.id, "rejected")}
                >
                  {t("rejectInvitation")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
