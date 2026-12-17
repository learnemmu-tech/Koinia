import type { FirebaseEvent } from "@/types/firebase-event";

export type EventInvitationStatus = "pending" | "accepted" | "rejected";

export type EventInvitationView = {
  id: string;
  eventId: string;
  invitingChurchId: string;
  invitingChurchName: string;
  receivingChurchId: string;
  status: EventInvitationStatus;
  createdAt: string;
  event: FirebaseEvent | null;
};
