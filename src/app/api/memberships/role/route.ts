import { NextResponse } from "next/server";

import { updateChurchMembershipRole } from "@/lib/organization/branch-membership-server";
import { getChurchMembershipRowById } from "@/lib/postgres/memberships";
import { userCanManageOrganization } from "@/lib/postgres/session";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import { isAssignableChurchRole } from "@/types/membership";
import {
  PRIVILEGE_SECURITY_EVENTS,
  recordPrivilegeSecurityEvent,
} from "@/lib/security/privilege-events";
import {
  readRequestFactorVerificationAge,
  requireServerStepUp,
  StepUpRequiredError,
} from "@/lib/security/step-up";

type RoleBody = {
  organizationId?: string;
  membershipId?: string;
  role?: string;
  mfaVerified?: unknown;
};

export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as RoleBody;
    void body.mfaVerified;
    const organizationId = body.organizationId?.trim();
    const membershipId = body.membershipId?.trim();
    const role = body.role?.trim();

    if (!organizationId || !membershipId || !role) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    if (!isAssignableChurchRole(role)) {
      return NextResponse.json(
        { error: "That role cannot be assigned." },
        { status: 400 }
      );
    }

    const target = await getChurchMembershipRowById(membershipId);
    if (!target) {
      return NextResponse.json({ error: "Membership not found" }, { status: 404 });
    }
    if (target.organizationId !== organizationId) {
      await recordPrivilegeSecurityEvent({
        eventType: PRIVILEGE_SECURITY_EVENTS.denied,
        outcome: "denied",
        clerkId: decoded.uid,
        organizationId,
        churchId: target.churchId,
        entityId: membershipId,
        metadata: { reason: "cross_tenant_organization" },
      });
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const allowed = await userCanManageOrganization(decoded.uid, organizationId);
    if (!allowed) {
      await recordPrivilegeSecurityEvent({
        eventType: PRIVILEGE_SECURITY_EVENTS.denied,
        outcome: "denied",
        clerkId: decoded.uid,
        organizationId,
        churchId: target.churchId,
        entityId: membershipId,
        metadata: { reason: "unauthorized_role_change" },
      });
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    try {
      await requireServerStepUp({
        clerkId: decoded.uid,
        operation: "church_role_change",
        organizationId,
        churchId: target.churchId,
        factorVerificationAge: await readRequestFactorVerificationAge(request),
        clientMfaVerified: body.mfaVerified,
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

    const membership = await updateChurchMembershipRole(
      membershipId,
      role,
      decoded.uid
    );

    await recordPrivilegeSecurityEvent({
      eventType: PRIVILEGE_SECURITY_EVENTS.churchRoleChanged,
      outcome: "success",
      clerkId: decoded.uid,
      organizationId,
      churchId: target.churchId,
      entityId: membershipId,
      metadata: { previousRole: target.role, nextRole: role },
      severity: role === "church_admin" ? "high" : "important",
    });

    return NextResponse.json({ success: true, membership });
  } catch (error) {
    console.error("[api/memberships/role]", error);
    return NextResponse.json(
      { error: "Failed to update role." },
      { status: 500 }
    );
  }
}
