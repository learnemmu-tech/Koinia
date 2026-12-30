import { NextResponse } from "next/server";

import { EmailService } from "@/lib/email";
import {
  createInvitation,
  listInvitationsForOrganization,
} from "@/lib/organization/invitation-server";
import { getMembershipForUser } from "@/lib/organization/organization-server";
import { getChurchRowById } from "@/lib/postgres/tenants";
import type { MembershipRole } from "@/types/membership";
import { roleMeetsMinimum } from "@/types/membership";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import {
  readRequestFactorVerificationAge,
  requireServerStepUp,
  StepUpRequiredError,
} from "@/lib/security/step-up";

const INVITE_ROLES: MembershipRole[] = [
  "org_admin",
  "church_admin",
  "branch_admin",
  "leader",
  "editor",
  "member",
  "volunteer",
];

export async function GET(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const organizationId = searchParams.get("organizationId")?.trim();

  if (!organizationId) {
    return NextResponse.json(
      { error: "organizationId is required" },
      { status: 400 }
    );
  }

  try {
    const membership = await getMembershipForUser(organizationId, decoded.uid);
    if (
      !membership ||
      membership.status !== "active" ||
      !roleMeetsMinimum(membership.role, "org_admin")
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const invitations = await listInvitationsForOrganization(organizationId);
    return NextResponse.json({ invitations });
  } catch (error) {
    console.error("[api/invitations] GET", error);
    return NextResponse.json(
      { error: "Failed to load invitations" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      organizationId?: string;
      churchId?: string;
      branchId?: string;
      role?: MembershipRole;
      email?: string;
      deliveryMethod?: "email" | "link";
    };

    const organizationId = body.organizationId?.trim();
    const churchId = body.churchId?.trim();
    const branchId = body.branchId?.trim();
    const role = body.role;

    if (!organizationId || !churchId || !branchId || !role) {
      return NextResponse.json(
        { error: "organizationId, churchId, branchId, and role are required" },
        { status: 400 }
      );
    }

    if (!INVITE_ROLES.includes(role)) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }

    const deliveryMethod = body.deliveryMethod ?? (body.email ? "email" : "link");
    if (deliveryMethod === "email" && !body.email?.trim()) {
      return NextResponse.json(
        { error: "Email is required for email invitations" },
        { status: 400 }
      );
    }

    try {
      await requireServerStepUp({
        clerkId: decoded.uid,
        operation: "administrator_invitation",
        organizationId,
        churchId,
        factorVerificationAge: await readRequestFactorVerificationAge(request),
      });
    } catch (error) {
      if (error instanceof StepUpRequiredError) {
        return NextResponse.json(
          { error: error.message, code: "step_up_required" },
          { status: 403 }
        );
      }
      throw error;
    }

    const invitation = await createInvitation({
      organizationId,
      churchId,
      branchId,
      role,
      email: body.email?.trim(),
      deliveryMethod,
      invitedBy: decoded.uid,
    });

    const { resolveAppOrigin } = await import("@/lib/join-url");
    const baseUrl = resolveAppOrigin();
    if (
      process.env.NODE_ENV === "production" &&
      /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(baseUrl)
    ) {
      return NextResponse.json(
        { error: "NEXT_PUBLIC_APP_URL is not configured." },
        { status: 500 }
      );
    }

    const inviteLink = `${baseUrl}/invite/${invitation.token}`;

    let emailSent = deliveryMethod !== "email";

    if (deliveryMethod === "email" && body.email?.trim()) {
      try {
        const church = await getChurchRowById(invitation.churchId);
        const expiresInDays = Math.max(
          1,
          Math.ceil((invitation.expiresAt - Date.now()) / (24 * 60 * 60 * 1000))
        );
        const result = await EmailService.sendChurchInvitation({
          to: body.email.trim(),
          role,
          inviteLink,
          churchName: church?.name,
          expiresInDays,
          organizationId: invitation.organizationId,
          idempotencyKey: `church-invitation:${invitation.token}`,
        });
        emailSent = result.success;
        if (!result.success) {
          console.error("[api/invitations] email dispatch failed");
        }
      } catch {
        emailSent = false;
        console.error("[api/invitations] email dispatch failed");
      }
    }

    if (deliveryMethod === "email" && body.email?.trim() && !emailSent) {
      return NextResponse.json({
        invitation,
        inviteLink,
        invitationCreated: true,
        emailSent: false,
        message:
          "Invitation created but email failed to send. Copy the link and share it manually.",
      });
    }

    return NextResponse.json({
      invitation,
      inviteLink,
      invitationCreated: true,
      emailSent: deliveryMethod === "email" ? emailSent : undefined,
    });
  } catch (error) {
    console.error("[api/invitations] POST", error);
    const raw = error instanceof Error ? error.message : "";
    const forbidden = raw.toLowerCase().includes("permission");
    return NextResponse.json(
      {
        error: forbidden
          ? "You do not have permission to create invitations."
          : "Failed to create invitation.",
      },
      { status: forbidden ? 403 : 500 }
    );
  }
}
