import { NextResponse } from "next/server";

import {
  approveBranchMembership,
  assertSafeChurchMemberMutation,
  bulkReviewBranchMemberships,
  listPendingBranchMemberships,
  rejectBranchMembership,
  removeBranchMembership,
} from "@/lib/organization/branch-membership-server";
import {
  getChurchMembershipRowById,
  getPublicUserDirectory,
} from "@/lib/postgres/memberships";
import { getChurchById } from "@/lib/postgres/tenants";
import {
  userCanManageOrganization,
  userCanReviewChurchMemberships,
} from "@/lib/postgres/session";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import { timed } from "@/lib/perf";
import { isSubscriptionLimitError } from "@/lib/subscription/subscription-server";
import {
  PRIVILEGE_SECURITY_EVENTS,
  recordPrivilegeSecurityEvent,
} from "@/lib/security/privilege-events";
import {
  readRequestFactorVerificationAge,
  requireServerStepUp,
  StepUpRequiredError,
} from "@/lib/security/step-up";

export async function GET(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const organizationId = searchParams.get("organizationId")?.trim();
  const branchId = searchParams.get("branchId")?.trim();

  if (!organizationId || !branchId) {
    return NextResponse.json(
      { error: "organizationId and branchId are required" },
      { status: 400 }
    );
  }

  try {
    const allowed = await timed("pending.auth", () =>
      userCanReviewChurchMemberships(decoded.uid, decoded.email, branchId)
    );
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const church = await getChurchById(branchId);
    if (!church || church.organizationId !== organizationId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const pending = await timed("pending.list", () =>
      listPendingBranchMemberships(organizationId, branchId)
    );
    const usersById = await timed("pending.directory", () =>
      getPublicUserDirectory(pending.map((item) => item.userId))
    );

    return NextResponse.json({ pending, usersById });
  } catch (error) {
    console.error("[api/memberships/pending]", error);
    return NextResponse.json(
      { error: "Failed to load pending members" },
      { status: 500 }
    );
  }
}

type ReviewBody = {
  organizationId?: string;
  membershipId?: string;
  membershipIds?: string[];
  action?: "approve" | "reject" | "remove";
};

export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as ReviewBody;

    const organizationId = body.organizationId?.trim();
    const membershipId = body.membershipId?.trim();
    const membershipIds = Array.isArray(body.membershipIds)
      ? body.membershipIds.map((id) => String(id).trim()).filter(Boolean)
      : membershipId
        ? [membershipId]
        : [];
    const action = body.action;

    if (!organizationId || !membershipIds.length || !action) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    for (const id of membershipIds) {
      const target = await getChurchMembershipRowById(id);
      if (!target) {
        return NextResponse.json({ error: "Membership not found" }, { status: 404 });
      }
      if (target.organizationId !== organizationId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const allowed = await userCanManageOrganization(
        decoded.uid,
        target.organizationId
      );
      if (!allowed) {
        await recordPrivilegeSecurityEvent({
          eventType: PRIVILEGE_SECURITY_EVENTS.denied,
          outcome: "denied",
          clerkId: decoded.uid,
          organizationId: target.organizationId,
          churchId: target.churchId,
          entityId: id,
          metadata: { reason: "unauthorized_membership_change", action },
        });
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    try {
      await requireServerStepUp({
        clerkId: decoded.uid,
        operation:
          action === "remove"
            ? "church_membership_remove"
            : action === "approve"
              ? "church_membership_approve"
              : "church_membership_reject",
        organizationId,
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

    if (membershipIds.length === 1) {
      if (action === "approve") {
        await approveBranchMembership(membershipIds[0]!, decoded.uid);
        await recordPrivilegeSecurityEvent({
          eventType: PRIVILEGE_SECURITY_EVENTS.churchMembershipApproved,
          outcome: "success",
          clerkId: decoded.uid,
          organizationId,
          entityId: membershipIds[0],
        });
      } else if (action === "reject") {
        await rejectBranchMembership(membershipIds[0]!);
        await recordPrivilegeSecurityEvent({
          eventType: PRIVILEGE_SECURITY_EVENTS.churchMembershipRejected,
          outcome: "success",
          clerkId: decoded.uid,
          organizationId,
          entityId: membershipIds[0],
        });
      } else if (action === "remove") {
        await assertSafeChurchMemberMutation(membershipIds[0]!, decoded.uid);
        await removeBranchMembership(membershipIds[0]!, decoded.uid);
        await recordPrivilegeSecurityEvent({
          eventType: PRIVILEGE_SECURITY_EVENTS.churchMembershipRemoved,
          outcome: "success",
          clerkId: decoded.uid,
          organizationId,
          entityId: membershipIds[0],
          severity: "high",
        });
      } else {
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
      }
    } else if (action === "remove") {
      for (const id of membershipIds) {
        await assertSafeChurchMemberMutation(id, decoded.uid);
        await removeBranchMembership(id, decoded.uid);
        await recordPrivilegeSecurityEvent({
          eventType: PRIVILEGE_SECURITY_EVENTS.churchMembershipRemoved,
          outcome: "success",
          clerkId: decoded.uid,
          organizationId,
          entityId: id,
          severity: "high",
        });
      }
    } else if (action === "approve" || action === "reject") {
      await bulkReviewBranchMemberships(membershipIds, action, decoded.uid);
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[api/memberships/pending]", error);
    return NextResponse.json(
      { error: "Failed to review member." },
      { status: 500 }
    );
  }
}
