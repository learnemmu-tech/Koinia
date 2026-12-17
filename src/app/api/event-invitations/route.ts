import { NextResponse } from "next/server";

import { verifyBearerToken } from "@/lib/email/verify-auth";
import {
  listPendingEventInvitationsForChurch,
  respondToEventInvitation,
} from "@/lib/postgres/event-invitations";
import { userCanManageChurch } from "@/lib/postgres/session";
import { isPostgresUuid } from "@/lib/postgres/uuid";

export async function GET(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const churchId = new URL(request.url).searchParams.get("churchId")?.trim() ?? "";
  if (!isPostgresUuid(churchId)) {
    return NextResponse.json({ error: "churchId is required" }, { status: 400 });
  }

  const allowed = await userCanManageChurch(decoded.uid, decoded.email, churchId);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const invitations = await listPendingEventInvitationsForChurch(churchId);
  return NextResponse.json({ invitations });
}

export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    invitationId?: string;
    decision?: string;
  };

  const decision =
    body.decision === "accepted" || body.decision === "rejected"
      ? body.decision
      : null;
  if (!decision || !body.invitationId?.trim()) {
    return NextResponse.json(
      { error: "invitationId and decision are required" },
      { status: 400 }
    );
  }

  const result = await respondToEventInvitation({
    invitationId: body.invitationId.trim(),
    decision,
    clerkUserId: decoded.uid,
    clerkEmail: decoded.email,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true });
}
