import { NextResponse } from "next/server";

import { verifyBearerToken } from "@/lib/email/verify-auth";
import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import {
  countPrayerRequestsByStatus,
  getArticlesByIds,
  getEventsByIds,
  getSermonsByIds,
  getSongsByIds,
  listArticles,
  listChurchMembersForAdmin,
  listDonationCampaigns,
  listDonations,
  listEvents,
  listPrayerRequests,
  listSermons,
  listSongs,
} from "@/lib/postgres/features";
import { getAllChurches, getChurchById } from "@/lib/postgres/tenants";
import {
  userCanAccessChurchContent,
  userCanManageChurch,
  userCanReviewChurchMemberships,
} from "@/lib/postgres/session";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { tenantContentQuery } from "@/lib/content/content-scope";
import { filterTenantContentByIds, filterTenantContentItems } from "@/lib/tenant-content-filters";
import {
  isTenantContentCollection,
  type CollectionName,
} from "@/lib/tenant-content-types";

export async function GET(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const collection = searchParams.get("collection")?.trim() ?? "";
  const churchId = searchParams.get("churchId")?.trim() ?? "";
  const requestedOrganizationId = searchParams.get("organizationId")?.trim() ?? "";
  const offset = Math.max(0, Number(searchParams.get("offset") ?? 0) || 0);
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 20) || 20));

  if (!isTenantContentCollection(collection)) {
    return NextResponse.json({ error: "Invalid collection" }, { status: 400 });
  }

  const appUser = await getAppUserByClerkId(decoded.uid);
  const isAdmin = isPlatformSuperAdmin(appUser?.platformRole);
  const viewerClerkId = decoded.uid;
  const viewerEmail = decoded.email;

  try {
    if (collection === "churches") {
      if (!isAdmin) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const churches = await getAllChurches();
      return NextResponse.json({
        items: churches.slice(offset, offset + limit),
        hasMore: churches.length > offset + limit,
      });
    }

    if (collection === "users") {
      const scopedChurchId = isAdmin ? churchId : appUser?.activeChurchId ?? churchId;
      if (!scopedChurchId) {
        return NextResponse.json({ items: [], hasMore: false });
      }
      // Member directory is admin-only (emails / roles). Regular members must not list.
      if (!isAdmin) {
        const allowed = await userCanManageChurch(
          decoded.uid,
          decoded.email,
          scopedChurchId
        );
        if (!allowed) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
      const members = await listChurchMembersForAdmin(scopedChurchId);
      const items = members.map((member) => ({
        id: member.clerkId ?? member.userId,
        name:
          [member.firstName, member.lastName].filter(Boolean).join(" ") || "Member",
        email: member.email,
        role: member.platformRole,
        createdAt: member.createdAt.getTime(),
      }));
      return NextResponse.json({
        items: items.slice(offset, offset + limit),
        hasMore: items.length > offset + limit,
      });
    }

    const ids = searchParams
      .get("ids")
      ?.split(",")
      .map((id) => id.trim())
      .filter(Boolean);

    if (ids?.length) {
      let byId: Array<{ churchId?: string }> = [];
      switch (collection) {
        case "songs":
          byId = await getSongsByIds(ids);
          break;
        case "sermons":
          byId = await getSermonsByIds(ids);
          break;
        case "articles":
          byId = await getArticlesByIds(ids);
          break;
        case "events":
          byId = await getEventsByIds(ids);
          break;
        default:
          return NextResponse.json({ error: "Invalid collection" }, { status: 400 });
      }

      if (!isAdmin) {
        const allowedChurchIds = new Set<string>();
        const deniedChurchIds = new Set<string>();
        const visible: typeof byId = [];
        for (const item of byId) {
          const itemChurchId = item.churchId?.trim() ?? "";
          if (!itemChurchId) continue;
          if (deniedChurchIds.has(itemChurchId)) continue;
          if (!allowedChurchIds.has(itemChurchId)) {
            const allowed = await userCanAccessChurchContent(
              decoded.uid,
              decoded.email,
              itemChurchId
            );
            if (allowed) allowedChurchIds.add(itemChurchId);
            else {
              deniedChurchIds.add(itemChurchId);
              continue;
            }
          }
          visible.push(item);
        }
        byId = visible;
      }

      const canManageByChurch = new Map<string, boolean>();
      async function canManageChurchContent(churchIdValue: string): Promise<boolean> {
        if (isAdmin) return true;
        const cached = canManageByChurch.get(churchIdValue);
        if (cached != null) return cached;
        const allowed = await userCanManageChurch(
          viewerClerkId,
          viewerEmail,
          churchIdValue
        );
        canManageByChurch.set(churchIdValue, allowed);
        return allowed;
      }

      const filtered: typeof byId = [];
      for (const item of byId) {
        const itemChurchId = item.churchId?.trim() ?? "";
        if (!itemChurchId) continue;
        const canManage = await canManageChurchContent(itemChurchId);
        const visible = filterTenantContentByIds(
          collection as CollectionName,
          [item],
          canManage
        );
        if (visible.length > 0) filtered.push(visible[0]!);
      }
      byId = filtered;

      return NextResponse.json({
        items: byId.slice(offset, offset + limit),
        hasMore: byId.length > offset + limit,
      });
    }

    if (!churchId) {
      return NextResponse.json({ items: [], hasMore: false });
    }

    const church = await getChurchById(churchId);
    if (!church) {
      return NextResponse.json({ items: [], hasMore: false });
    }

    const [allowed, canManage] = await Promise.all([
      isAdmin
        ? Promise.resolve(true)
        : userCanAccessChurchContent(decoded.uid, decoded.email, churchId),
      isAdmin
        ? Promise.resolve(true)
        : userCanManageChurch(decoded.uid, decoded.email, churchId),
    ]);

    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (collection === "donations") {
      const churchOrganizationId = church.organizationId?.trim() ?? "";
      if (
        !churchOrganizationId ||
        (requestedOrganizationId && requestedOrganizationId !== churchOrganizationId)
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const canReviewDonations =
        isAdmin ||
        (await userCanReviewChurchMemberships(
          decoded.uid,
          decoded.email,
          churchId
        ));
      if (!canReviewDonations) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const scope = tenantContentQuery({
      organizationId: church.organizationId ?? "",
      churchId,
      branchId: churchId,
    });

    const statusFilter = searchParams.get("status")?.trim() || undefined;
    const countOnly = searchParams.get("countOnly") === "true";

    if (collection === "prayerRequests" && countOnly && statusFilter) {
      const count = await countPrayerRequestsByStatus(scope, statusFilter);
      return NextResponse.json({ count, items: [], hasMore: false });
    }

    const pageOptions = {
      publishedOnly: !canManage,
      limit: limit + 1,
      offset,
    };

    let items: unknown[] = [];
    switch (collection) {
      case "songs":
        items = await listSongs(scope, pageOptions);
        break;
      case "sermons":
        items = await listSermons(scope, pageOptions);
        break;
      case "articles":
        items = await listArticles(scope, pageOptions);
        break;
      case "events":
        items = await listEvents(scope, pageOptions);
        break;
      case "prayerRequests":
        items = await listPrayerRequests(scope, {
          limit: limit + 1,
          offset,
          status: statusFilter,
        });
        break;
      case "donationCampaigns":
        items = await listDonationCampaigns(scope, pageOptions);
        if (!canManage) {
          const { toPublicDonationCampaign } = await import(
            "@/lib/donations/public-campaign-dto"
          );
          items = (items as Array<Parameters<typeof toPublicDonationCampaign>[0]>).map(
            toPublicDonationCampaign
          );
        }
        break;
      case "donations":
        items = await listDonations(scope);
        break;
    }

    items = filterTenantContentItems(collection, items, canManage);

    if (collection === "prayerRequests" || collection === "donations") {
      return NextResponse.json({
        items: items.slice(0, limit),
        hasMore: items.length > limit,
      });
    }

    return NextResponse.json({
      items: items.slice(0, limit),
      hasMore: items.length > limit,
    });
  } catch (error) {
    console.error("[api/tenant-content]", error);
    return NextResponse.json(
      { error: "Failed to load content" },
      { status: 500 }
    );
  }
}
