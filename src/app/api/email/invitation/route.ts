import { NextResponse } from "next/server";

import { EmailService } from "@/lib/email";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import { getMembershipForUser } from "@/lib/organization/organization-server";
import { getInvitationByToken } from "@/lib/postgres/invitations";
import { getChurchRowById } from "@/lib/postgres/tenants";
import { rateLimitEmailSend } from "@/lib/rate-limit";
import { roleMeetsMinimum } from "@/types/membership";

function invitationTokenFromLink(inviteLink: string): string | null {
  try {
    const path = new URL(inviteLink).pathname;
    const match = path.match(/\/invite\/([^/]+)\/?$/);
    return match?.[1]?.trim() || null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const authUser = await verifyBearerToken(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const emailLimit = await rateLimitEmailSend(authUser.uid);
  if (!emailLimit.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  try {
    const body = (await request.json()) as {
      email?: string;
      inviteLink?: string;
      role?: string;
    };

    const email = body.email?.trim();
    const inviteLink = body.inviteLink?.trim();

    if (!email || !inviteLink) {
      return NextResponse.json(
        { error: "email and inviteLink are required" },
        { status: 400 }
      );
    }

    const token = invitationTokenFromLink(inviteLink);
    if (!token) {
      return NextResponse.json({ error: "Invalid invite link" }, { status: 400 });
    }

    const invitation = await getInvitationByToken(token);
    if (!invitation || invitation.status !== "pending") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const storedEmail = invitation.email?.trim().toLowerCase();
    if (!storedEmail || email.toLowerCase() !== storedEmail) {
      return NextResponse.json(
        { error: "Invitation recipient cannot be changed." },
        { status: 400 }
      );
    }

    const membership = await getMembershipForUser(
      invitation.organizationId,
      authUser.uid
    );
    if (
      !membership ||
      membership.status !== "active" ||
      !roleMeetsMinimum(membership.role, "org_admin")
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const church = await getChurchRowById(invitation.churchId);
    const expiresInDays = Math.max(
      1,
      Math.ceil((invitation.expiresAt - Date.now()) / (24 * 60 * 60 * 1000))
    );
    const result = await EmailService.sendChurchInvitation({
      to: email,
      role: invitation.role,
      inviteLink,
      churchName: church?.name,
      expiresInDays,
      organizationId: invitation.organizationId,
      idempotencyKey: `church-invitation:${token}`,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error ?? "Failed to send email" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[api/email/invitation]", error);
    return NextResponse.json(
      { error: "Failed to send invitation email" },
      { status: 500 }
    );
  }
}
