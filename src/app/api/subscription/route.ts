import { NextResponse } from "next/server";

import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import { getOrganizationsForUser } from "@/lib/organization/organization-server";
import { resolveTenantScopeForChurch } from "@/lib/organization/resolve-tenant-scope";
import {
  getAppUserByClerkId,
} from "@/lib/postgres/app-user";
import { postgresUuidOrEmpty } from "@/lib/postgres/uuid";
import {
  getOrgMembershipRow,
  listChurchMembershipsForUser,
  userCanAccessChurchContent,
} from "@/lib/postgres/session";
import {
  ensureSubscriptionDocument,
  getSubscriptionSnapshot,
  getSubscriptionSnapshotForChurch,
} from "@/lib/subscription/subscription-server";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import { timed } from "@/lib/perf";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const organizationIdParam = searchParams.get("organizationId")?.trim();
  const churchIdParam = postgresUuidOrEmpty(searchParams.get("churchId"));

  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const appUser = await getAppUserByClerkId(decoded.uid);
    if (!appUser) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let organizationId = organizationIdParam;
    const isSuperAdmin = isPlatformSuperAdmin(appUser.platformRole);

    if (churchIdParam) {
      const scope = await resolveTenantScopeForChurch(churchIdParam);
      if (!scope.organizationId) {
        return NextResponse.json({ error: "Organization not found" }, { status: 404 });
      }
      if (organizationIdParam && organizationIdParam !== scope.organizationId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      organizationId = scope.organizationId;
      if (!isSuperAdmin) {
        const canAccess = await userCanAccessChurchContent(
          decoded.uid,
          decoded.email,
          churchIdParam
        );
        if (!canAccess) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    } else {
      if (!organizationId) {
        organizationId = appUser.organizationId ?? "";
        if (!organizationId) {
          const orgs = await getOrganizationsForUser(decoded.uid);
          organizationId = orgs[0]?.id;
        }
      }

      if (!organizationId) {
        return NextResponse.json({ error: "Organization not found" }, { status: 404 });
      }

      if (!isSuperAdmin) {
        const [orgRow, churchRows] = await Promise.all([
          getOrgMembershipRow(appUser.id, organizationId),
          listChurchMembershipsForUser(appUser.id),
        ]);
        const isMemberOfOrg =
          orgRow?.status === "active" ||
          churchRows.some(
            (row) =>
              row.organizationId === organizationId && row.status === "active"
          );
        if (!isMemberOfOrg) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    }

    const subscription = await timed("subscription.ensure", () =>
      ensureSubscriptionDocument(organizationId)
    );
    const snapshot = await timed("subscription.snapshot", () =>
      churchIdParam && !organizationIdParam
        ? getSubscriptionSnapshotForChurch(churchIdParam)
        : getSubscriptionSnapshot(organizationId, subscription)
    );

    return NextResponse.json(snapshot);
  } catch (error) {
    console.error("[api/subscription]", error);
    return NextResponse.json(
      { error: "Failed to load subscription" },
      { status: 500 }
    );
  }
}
