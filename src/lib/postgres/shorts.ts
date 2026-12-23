import "server-only";

import { and, asc, desc, eq, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  churches,
  users,
  videoShortComments,
  videoShortLikes,
  videoShortReports,
  videoShorts,
} from "@/db/schema";
import { deleteStoredMediaUrls } from "@/lib/storage/object-storage";
import { fetchShortProviderThumbnail } from "@/lib/media/short-provider-thumbnail";
import {
  isLegacyUploadedShortUrl,
  parseExternalVideoUrl,
} from "@/lib/media-url-validation";
import { syncShortStoredObjectVisibility } from "@/lib/storage/stored-objects";
import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import type { ContentQueryInput } from "@/lib/content/content-scope";
import { contentScopeWhere, resolveContentQuery } from "@/lib/content/content-scope";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import {
  getUsersByIds,
  userCanAccessChurchContent,
  userCanManageChurch,
} from "@/lib/postgres/session";
import { getChurchById } from "@/lib/postgres/tenants";
import { TRIAL_EXPIRED_MESSAGE } from "@/lib/subscription/trial";
import type {
  ShortCategory,
  ShortModerationStatus,
  ShortVisibility,
  ShortsFeedFilter,
  VideoShort,
  VideoShortComment,
  VideoShortCreator,
} from "@/types/video-short";

type ShortRow = typeof videoShorts.$inferSelect;

async function assertShortOrganizationWritable(short: {
  organizationId?: string | null;
  contentScope?: string | null;
}): Promise<void> {
  if (short.contentScope === "platform_public") return;
  const { assertSubscriptionWritable, SubscriptionLimitError } = await import(
    "@/lib/subscription/subscription-server"
  );
  const organizationId = short.organizationId?.trim();
  if (!organizationId) {
    throw new SubscriptionLimitError(TRIAL_EXPIRED_MESSAGE);
  }
  await assertSubscriptionWritable(organizationId);
}

/** Supabase Storage path segment only — not database ownership. */
export function shortStoragePathPrefix(short: {
  contentScope?: string | null;
  churchId?: string | null;
}): string {
  if (short.contentScope === "platform_public") return "platform";
  const churchId = short.churchId?.trim();
  if (!churchId) {
    throw new Error("Missing church context for tenant Short storage.");
  }
  return churchId;
}

export async function userCanManageShortRecord(
  clerkId: string,
  email: string | undefined,
  short: ShortRow
): Promise<boolean> {
  if (short.contentScope === "platform_public") {
    const appUser = await getAppUserByClerkId(clerkId);
    return isPlatformSuperAdmin(appUser?.platformRole);
  }
  if (!short.churchId) return false;
  return userCanManageChurch(clerkId, email, short.churchId);
}

function mapCreator(
  user: typeof users.$inferSelect,
  clerkPhotoUrl?: string | null
): VideoShortCreator {
  const firstName = user.firstName ?? "";
  const lastName = user.lastName ?? "";
  const displayName = `${firstName} ${lastName}`.trim() || user.email;
  return {
    id: user.id,
    firstName,
    lastName,
    displayName,
    photoUrl: clerkPhotoUrl ?? null,
  };
}

function mapShortRow(
  row: ShortRow,
  creator: VideoShortCreator,
  churchName: string,
  likedByMe = false,
  canManage = false
): VideoShort {
  return {
    id: row.id,
    organizationId: row.organizationId ?? "",
    churchId: row.churchId ?? "",
    userId: row.userId,
    videoUrl: row.videoUrl,
    thumbnailUrl: row.thumbnailUrl,
    caption: row.caption,
    category: row.category as ShortCategory,
    duration: row.duration,
    visibility: row.visibility as ShortVisibility,
    moderationStatus: row.moderationStatus as ShortModerationStatus,
    viewCount: row.viewCount,
    likeCount: row.likeCount,
    commentCount: row.commentCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    creator,
    churchName,
    likedByMe,
    canManage,
  };
}

async function loadCreatorsMap(userIds: string[]) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return new Map<string, VideoShortCreator>();
  const rows = await getUsersByIds(unique);
  const map = new Map<string, VideoShortCreator>();
  for (const row of rows) {
    map.set(row.id, mapCreator(row));
  }
  return map;
}

export async function getShortById(shortId: string) {
  const [row] = await db
    .select()
    .from(videoShorts)
    .where(eq(videoShorts.id, shortId))
    .limit(1);
  return row ?? null;
}

export async function canViewShort(
  short: ShortRow,
  clerkId: string | null,
  email: string | undefined
): Promise<boolean> {
  const isPubliclyPublished =
    Boolean(short.videoUrl) &&
    Boolean(short.publishedAt) &&
    short.moderationStatus === "published";

  if (isPubliclyPublished) {
    if (short.contentScope === "platform_public") {
      return short.visibility === "public";
    }
    if (short.visibility === "public") return true;
    if (!clerkId || !short.churchId) return false;
    return userCanAccessChurchContent(clerkId, email, short.churchId);
  }

  if (!clerkId || !short.videoUrl) return false;

  const appUser = await getAppUserByClerkId(clerkId);
  if (!appUser) return false;
  if (appUser.id === short.userId) return true;
  return userCanManageShortRecord(clerkId, email, short);
}

async function requireViewableShort(
  shortId: string,
  clerkId: string | null,
  email?: string
) {
  const short = await getShortById(shortId);
  if (!short) throw new Error("Short not found.");
  const canView = await canViewShort(short, clerkId, email);
  if (!canView) throw new Error("Short not found.");
  return short;
}

function escapeLikePattern(value: string) {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export async function listShortsForScope(input: {
  query: ContentQueryInput;
  filter: ShortsFeedFilter;
  queryText?: string | null;
  viewerClerkId?: string | null;
  viewerEmail?: string;
  limit?: number;
}): Promise<VideoShort[]> {
  const resolved = resolveContentQuery(input.query);
  if (resolved.kind === "empty") return [];

  const limit = Math.min(input.limit ?? 30, 50);
  const viewerClerkId = input.viewerClerkId ?? null;

  let scopeCondition;
  let churchId = "";
  let organizationId = "";

  if (resolved.kind === "platform_public") {
    scopeCondition = and(
      contentScopeWhere(
        {
          contentScope: videoShorts.contentScope,
          organizationId: videoShorts.organizationId,
          churchId: videoShorts.churchId,
        },
        resolved
      ),
      eq(videoShorts.visibility, "public")
    );
  } else {
    churchId = resolved.churchId;
    organizationId = resolved.organizationId;

    let canViewChurchOnly = false;
    if (viewerClerkId) {
      canViewChurchOnly = await userCanAccessChurchContent(
        viewerClerkId,
        input.viewerEmail,
        churchId
      );
    }

    const ownChurchVisibility = canViewChurchOnly
      ? or(
          eq(videoShorts.visibility, "public"),
          eq(videoShorts.visibility, "church")
        )
      : eq(videoShorts.visibility, "public");

    scopeCondition =
      input.filter === "latest" && organizationId ?
        and(
          eq(videoShorts.contentScope, "organization"),
          eq(videoShorts.organizationId, organizationId),
          or(
            eq(videoShorts.visibility, "public"),
            and(eq(videoShorts.churchId, churchId), ownChurchVisibility)
          )
        )
      : and(
          eq(videoShorts.contentScope, "organization"),
          eq(videoShorts.organizationId, organizationId),
          eq(videoShorts.churchId, churchId),
          ownChurchVisibility
        );
  }

  const search = input.queryText?.trim() ?? "";
  const searchCondition =
    search ?
      (() => {
        const pattern = `%${escapeLikePattern(search)}%`;
        return or(
          ilike(videoShorts.caption, pattern),
          // `category` is a Postgres enum, so it needs an explicit text cast.
          sql`${videoShorts.category}::text ilike ${pattern}`,
          ilike(churches.name, pattern),
          ilike(users.email, pattern),
          sql`concat_ws(' ', ${users.firstName}, ${users.lastName}) ilike ${pattern}`
        );
      })()
    : undefined;

  const joined = await db
    .select({ short: videoShorts, churchName: churches.name })
    .from(videoShorts)
    .leftJoin(users, eq(users.id, videoShorts.userId))
    .leftJoin(churches, eq(churches.id, videoShorts.churchId))
    .where(
      and(
        isNotNull(videoShorts.videoUrl),
        isNotNull(videoShorts.publishedAt),
        eq(videoShorts.moderationStatus, "published"),
        scopeCondition,
        searchCondition
      )
    )
    .orderBy(desc(videoShorts.publishedAt))
    .limit(limit);

  const rows = joined.map((row) => row.short);
  const churchNames = new Map(
    joined.map((row) => [
      row.short.id,
      row.churchName ?? (row.short.contentScope === "platform_public" ? "FaithSouls" : "Church"),
    ])
  );
  const creators = await loadCreatorsMap(rows.map((row) => row.userId));

  let likedIds = new Set<string>();
  let isAdmin = false;
  let viewerUserId: string | null = null;
  if (viewerClerkId) {
    const appUser = await getAppUserByClerkId(viewerClerkId);
    if (appUser) {
      viewerUserId = appUser.id;
      if (resolved.kind === "tenant" && churchId) {
        isAdmin = await userCanManageChurch(
          viewerClerkId,
          input.viewerEmail,
          churchId
        );
      }
      if (rows.length > 0) {
        const likes = await db
          .select({ shortId: videoShortLikes.shortId })
          .from(videoShortLikes)
          .where(
            and(
              eq(videoShortLikes.userId, appUser.id),
              inArray(
                videoShortLikes.shortId,
                rows.map((row) => row.id)
              )
            )
          );
        likedIds = new Set(likes.map((like) => like.shortId));
      }
    }
  }

  return rows.map((row) =>
    mapShortRow(
      row,
      creators.get(row.userId) ?? {
        id: row.userId,
        firstName: "",
        lastName: "",
        displayName: "Member",
        photoUrl: null,
      },
      churchNames.get(row.id) ?? "Church",
      likedIds.has(row.id),
      (isAdmin && row.churchId === churchId) || row.userId === viewerUserId
    )
  );
}

export async function createShortDraft(input: {
  clerkId: string;
  email?: string;
  churchId?: string;
  contentScope?: "organization" | "platform_public";
  caption: string;
  category: ShortCategory;
  visibility: ShortVisibility;
}) {
  const contentScope = input.contentScope ?? "organization";
  const appUser = await getAppUserByClerkId(input.clerkId);
  if (!appUser) {
    throw new Error("Application user not found.");
  }

  if (contentScope === "platform_public") {
    if (!isPlatformSuperAdmin(appUser.platformRole)) {
      throw new Error("Forbidden");
    }

    const [inserted] = await db
      .insert(videoShorts)
      .values({
        contentScope: "platform_public",
        organizationId: null,
        churchId: null,
        userId: appUser.id,
        caption: input.caption.trim(),
        category: input.category,
        visibility: "public",
        moderationStatus: "draft",
      })
      .returning();

    if (!inserted) {
      throw new Error("Failed to create Short.");
    }

    return inserted;
  }

  const churchId = input.churchId?.trim() ?? "";
  if (!churchId) {
    throw new Error("No active church context");
  }

  const allowed = await userCanAccessChurchContent(
    input.clerkId,
    input.email,
    churchId
  );
  if (!allowed) {
    throw new Error("You must be an active church member to post Shorts.");
  }

  const church = await getChurchById(churchId);
  if (!church?.organizationId) {
    throw new Error("Church not found.");
  }
  const { assertUsageAllowed } = await import("@/lib/subscription/subscription-server");
  await assertUsageAllowed(church.organizationId, "shorts");

  const [inserted] = await db
    .insert(videoShorts)
    .values({
      contentScope: "organization",
      organizationId: church.organizationId,
      churchId: church.id,
      userId: appUser.id,
      caption: input.caption.trim(),
      category: input.category,
      visibility: input.visibility,
      moderationStatus: "draft",
    })
    .returning();

  if (!inserted) {
    throw new Error("Failed to create Short.");
  }

  return inserted;
}

function resolveShortVideoUrl(input: {
  nextUrl: string;
  currentUrl?: string | null;
}): string {
  const nextUrl = input.nextUrl.trim();
  if (isLegacyUploadedShortUrl(nextUrl)) {
    if (input.currentUrl && nextUrl === input.currentUrl) return nextUrl;
    throw new Error("Shorts must use an external video URL.");
  }
  const parsed = parseExternalVideoUrl(nextUrl, "short");
  if (!parsed) {
    throw new Error(
      "Enter a YouTube Short, Instagram Reel, Facebook Reel, or another supported vertical video URL."
    );
  }
  return parsed.canonicalUrl;
}

export async function publishShort(input: {
  shortId: string;
  clerkId: string;
  email?: string;
  videoUrl: string;
  thumbnailUrl?: string | null;
  duration?: number | null;
  caption?: string;
  category?: ShortCategory;
  visibility?: ShortVisibility;
  publish?: boolean;
}) {
  const short = await getShortById(input.shortId);
  if (!short) throw new Error("Short not found.");

  const isOwner = (await getAppUserByClerkId(input.clerkId))?.id === short.userId;
  const isAdmin = await userCanManageShortRecord(
    input.clerkId,
    input.email,
    short
  );
  if (!isOwner && !isAdmin) {
    throw new Error("Unauthorized");
  }

  if (!isAdmin && short.moderationStatus === "published") {
    throw new Error("Unauthorized");
  }

  await assertShortOrganizationWritable(short);

  const videoUrl = resolveShortVideoUrl({
    nextUrl: input.videoUrl,
    currentUrl: short.videoUrl,
  });
  const keepsUploadedVideo =
    isLegacyUploadedShortUrl(videoUrl) && videoUrl === short.videoUrl;
  const providerThumbnail = keepsUploadedVideo
    ? null
    : await fetchShortProviderThumbnail(videoUrl);
  const thumbnailUrl =
    keepsUploadedVideo ? short.thumbnailUrl
    : videoUrl === short.videoUrl && short.thumbnailUrl ? short.thumbnailUrl
    : providerThumbnail;

  const now = new Date();
  const saveAsDraft = input.publish === false;
  const publishDirectly = isAdmin && !saveAsDraft;
  const isFirstPublish =
    publishDirectly &&
    (!short.publishedAt || short.moderationStatus !== "published");

  const [updated] = await db
    .update(videoShorts)
    .set({
      videoUrl,
      thumbnailUrl,
      duration: input.duration ?? short.duration,
      caption: input.caption?.trim() ?? short.caption,
      category: input.category ?? short.category,
      visibility: input.visibility ?? short.visibility,
      publishedAt: saveAsDraft ? null : publishDirectly ? (short.publishedAt ?? now) : null,
      moderationStatus:
        saveAsDraft ? "draft"
        : publishDirectly ? "published"
        : "pending_review",
      updatedAt: now,
    })
    .where(eq(videoShorts.id, short.id))
    .returning();

  await syncShortStoredObjectVisibility({
    videoUrl: updated!.videoUrl,
    thumbnailUrl: updated!.thumbnailUrl,
    published: Boolean(updated!.publishedAt) && updated!.moderationStatus === "published",
    visibility: updated!.visibility,
  });

  return {
    ...updated!,
    isFirstPublish,
    submittedForReview: !publishDirectly && short.moderationStatus !== "pending_review",
  };
}

export async function listPendingReviewShorts(input: {
  clerkId: string;
  email?: string;
  churchId: string;
}): Promise<VideoShort[]> {
  const allowed = await userCanManageChurch(
    input.clerkId,
    input.email,
    input.churchId
  );
  if (!allowed) {
    throw new Error("Forbidden");
  }

  const church = await getChurchById(input.churchId);
  const churchName = church?.name?.trim() || "Church";

  const rows = await db
    .select()
    .from(videoShorts)
    .where(
      and(
        eq(videoShorts.churchId, input.churchId),
        eq(videoShorts.moderationStatus, "pending_review"),
        isNotNull(videoShorts.videoUrl)
      )
    )
    .orderBy(desc(videoShorts.updatedAt))
    .limit(50);

  const creators = await loadCreatorsMap(rows.map((row) => row.userId));
  return rows.map((row) =>
    mapShortRow(
      row,
      creators.get(row.userId) ?? {
        id: row.userId,
        firstName: "",
        lastName: "",
        displayName: "Member",
        photoUrl: null,
      },
      churchName,
      false,
      true
    )
  );
}

export async function countPendingReviewShorts(churchId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(videoShorts)
    .where(
      and(
        eq(videoShorts.churchId, churchId),
        eq(videoShorts.moderationStatus, "pending_review"),
        isNotNull(videoShorts.videoUrl)
      )
    );
  return Number(row?.count ?? 0);
}

export async function moderateShort(input: {
  shortId: string;
  clerkId: string;
  email?: string;
  action: "approve" | "reject";
}) {
  const short = await getShortById(input.shortId);
  if (!short) throw new Error("Short not found.");

  const isAdmin = await userCanManageShortRecord(
    input.clerkId,
    input.email,
    short
  );
  if (!isAdmin) {
    throw new Error("Unauthorized");
  }

  if (short.moderationStatus !== "pending_review") {
    throw new Error("Short is not awaiting review.");
  }

  await assertShortOrganizationWritable(short);

  const now = new Date();
  const [updated] = await db
    .update(videoShorts)
    .set(
      input.action === "approve" ?
        {
          moderationStatus: "published" as const,
          publishedAt: short.publishedAt ?? now,
          updatedAt: now,
        }
      : {
          moderationStatus: "rejected" as const,
          publishedAt: null,
          updatedAt: now,
        }
    )
    .where(eq(videoShorts.id, short.id))
    .returning();

  await syncShortStoredObjectVisibility({
    videoUrl: updated!.videoUrl,
    thumbnailUrl: updated!.thumbnailUrl,
    published: Boolean(updated!.publishedAt) && updated!.moderationStatus === "published",
    visibility: updated!.visibility,
  });

  return updated!;
}

export async function updateShortMetadata(input: {
  shortId: string;
  clerkId: string;
  email?: string;
  caption?: string;
  category?: ShortCategory;
  visibility?: ShortVisibility;
}) {
  const short = await getShortById(input.shortId);
  if (!short) throw new Error("Short not found.");

  const appUser = await getAppUserByClerkId(input.clerkId);
  const isOwner = appUser?.id === short.userId;
  const isAdmin = await userCanManageShortRecord(
    input.clerkId,
    input.email,
    short
  );
  if (!isOwner && !isAdmin) throw new Error("Unauthorized");

  await assertShortOrganizationWritable(short);

  const [updated] = await db
    .update(videoShorts)
    .set({
      caption: input.caption?.trim() ?? short.caption,
      category: input.category ?? short.category,
      visibility: input.visibility ?? short.visibility,
      updatedAt: new Date(),
    })
    .where(eq(videoShorts.id, short.id))
    .returning();

  await syncShortStoredObjectVisibility({
    videoUrl: updated!.videoUrl,
    thumbnailUrl: updated!.thumbnailUrl,
    published: Boolean(updated!.publishedAt) && updated!.moderationStatus === "published",
    visibility: updated!.visibility,
  });

  return updated!;
}

export async function updateShortThumbnailUrl(input: {
  shortId: string;
  clerkId: string;
  email?: string;
  thumbnailUrl: string | null;
}) {
  const short = await getShortById(input.shortId);
  if (!short) throw new Error("Short not found.");

  const appUser = await getAppUserByClerkId(input.clerkId);
  const isOwner = appUser?.id === short.userId;
  const isAdmin = await userCanManageShortRecord(
    input.clerkId,
    input.email,
    short
  );
  if (!isOwner && !isAdmin) throw new Error("Unauthorized");

  await assertShortOrganizationWritable(short);

  void input.thumbnailUrl;
  throw new Error("Shorts use the video provider thumbnail.");
}

export async function setShortThumbnailUrl(
  shortId: string,
  thumbnailUrl: string | null
) {
  await db
    .update(videoShorts)
    .set({
      thumbnailUrl,
      updatedAt: new Date(),
    })
    .where(eq(videoShorts.id, shortId));
}

export async function deleteShort(input: {
  shortId: string;
  clerkId: string;
  email?: string;
}) {
  const short = await getShortById(input.shortId);
  if (!short) throw new Error("Short not found.");

  const appUser = await getAppUserByClerkId(input.clerkId);
  const isOwner = appUser?.id === short.userId;
  const isAdmin = await userCanManageShortRecord(
    input.clerkId,
    input.email,
    short
  );
  if (!isOwner && !isAdmin) throw new Error("Unauthorized");

  await assertShortOrganizationWritable(short);

  await deleteStoredMediaUrls(short.videoUrl, short.thumbnailUrl);
  await db.delete(videoShorts).where(eq(videoShorts.id, short.id));
}

export async function incrementShortViewCount(shortId: string) {
  await db
    .update(videoShorts)
    .set({ viewCount: sql`${videoShorts.viewCount} + 1` })
    .where(eq(videoShorts.id, shortId));
}

export async function toggleShortLike(input: {
  shortId: string;
  clerkId: string;
  email?: string;
}) {
  const short = await requireViewableShort(input.shortId, input.clerkId, input.email);

  const appUser = await getAppUserByClerkId(input.clerkId);
  if (!appUser) throw new Error("Unauthorized");

  const [existing] = await db
    .select()
    .from(videoShortLikes)
    .where(
      and(
        eq(videoShortLikes.shortId, short.id),
        eq(videoShortLikes.userId, appUser.id)
      )
    )
    .limit(1);

  if (existing) {
    await db.delete(videoShortLikes).where(eq(videoShortLikes.id, existing.id));
    await db
      .update(videoShorts)
      .set({
        likeCount: sql`GREATEST(${videoShorts.likeCount} - 1, 0)`,
      })
      .where(eq(videoShorts.id, short.id));

    const [updated] = await db
      .select({ likeCount: videoShorts.likeCount })
      .from(videoShorts)
      .where(eq(videoShorts.id, short.id))
      .limit(1);

    return { liked: false, likeCount: updated?.likeCount ?? Math.max(0, short.likeCount - 1) };
  }

  await db.insert(videoShortLikes).values({
    shortId: short.id,
    userId: appUser.id,
  });
  await db
    .update(videoShorts)
    .set({ likeCount: sql`${videoShorts.likeCount} + 1` })
    .where(eq(videoShorts.id, short.id));

  const [updated] = await db
    .select({ likeCount: videoShorts.likeCount })
    .from(videoShorts)
    .where(eq(videoShorts.id, short.id))
    .limit(1);

  return { liked: true, likeCount: updated?.likeCount ?? short.likeCount + 1 };
}

/**
 * Loads every comment for a Short in one query and builds the reply tree in
 * memory. Top-level comments stay newest-first; replies read oldest-first so a
 * thread reads like a conversation.
 */
export async function listShortComments(shortId: string): Promise<VideoShortComment[]> {
  const rows = await db
    .select()
    .from(videoShortComments)
    .where(eq(videoShortComments.shortId, shortId))
    .orderBy(asc(videoShortComments.createdAt))
    .limit(300);

  const creators = await loadCreatorsMap(rows.map((row) => row.userId));

  const nodes = new Map<string, VideoShortComment>();
  for (const row of rows) {
    nodes.set(row.id, {
      id: row.id,
      shortId: row.shortId,
      userId: row.userId,
      parentId: row.parentId ?? null,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      creator:
        creators.get(row.userId) ?? {
          id: row.userId,
          firstName: "",
          lastName: "",
          displayName: "Member",
          photoUrl: null,
        },
      replies: [],
    });
  }

  const roots: VideoShortComment[] = [];
  for (const row of rows) {
    const node = nodes.get(row.id)!;
    const parent = row.parentId ? nodes.get(row.parentId) : undefined;
    if (parent && parent.id !== node.id) {
      parent.replies.push(node);
    } else {
      roots.push(node);
    }
  }

  roots.reverse();
  return roots;
}

export async function getShortCommentsForViewer(
  shortId: string,
  viewerClerkId?: string | null,
  viewerEmail?: string
): Promise<VideoShortComment[]> {
  await requireViewableShort(shortId, viewerClerkId ?? null, viewerEmail);
  return listShortComments(shortId);
}

export async function addShortComment(input: {
  shortId: string;
  clerkId: string;
  email?: string;
  body: string;
  parentId?: string | null;
}) {
  const short = await requireViewableShort(input.shortId, input.clerkId, input.email);

  const appUser = await getAppUserByClerkId(input.clerkId);
  if (!appUser) throw new Error("Unauthorized");

  const body = input.body.trim();
  if (!body) throw new Error("Comment cannot be empty.");

  let parentId: string | null = null;
  const requestedParentId = input.parentId?.trim();
  if (requestedParentId) {
    const [parent] = await db
      .select({
        id: videoShortComments.id,
        shortId: videoShortComments.shortId,
      })
      .from(videoShortComments)
      .where(eq(videoShortComments.id, requestedParentId))
      .limit(1);

    if (!parent || parent.shortId !== short.id) {
      throw new Error("Parent comment not found.");
    }
    parentId = parent.id;
  }

  const [inserted] = await db
    .insert(videoShortComments)
    .values({
      shortId: short.id,
      userId: appUser.id,
      parentId,
      body,
    })
    .returning();

  await db
    .update(videoShorts)
    .set({ commentCount: sql`${videoShorts.commentCount} + 1` })
    .where(eq(videoShorts.id, short.id));

  return inserted!;
}

export async function deleteShortComment(input: {
  commentId: string;
  clerkId: string;
  email?: string;
}) {
  const [comment] = await db
    .select()
    .from(videoShortComments)
    .where(eq(videoShortComments.id, input.commentId))
    .limit(1);
  if (!comment) throw new Error("Comment not found.");

  const short = await getShortById(comment.shortId);
  if (!short) throw new Error("Short not found.");

  const appUser = await getAppUserByClerkId(input.clerkId);
  const isOwner = appUser?.id === comment.userId;
  const isAdmin = await userCanManageShortRecord(
    input.clerkId,
    input.email,
    short
  );
  if (!isOwner && !isAdmin) throw new Error("Unauthorized");

  // Replies cascade in the database, so the counter must drop by the whole thread.
  const threadSize = await db.execute<{ total: number }>(sql`
    with recursive thread as (
      select id from video_short_comments where id = ${comment.id}
      union all
      select child.id
      from video_short_comments child
      join thread on child.parent_id = thread.id
    )
    select count(*)::int as total from thread
  `);
  const removed = Number(threadSize.rows?.[0]?.total ?? 1) || 1;

  await db
    .delete(videoShortComments)
    .where(eq(videoShortComments.id, comment.id));
  await db
    .update(videoShorts)
    .set({
      commentCount: sql`GREATEST(${videoShorts.commentCount} - ${removed}, 0)`,
    })
    .where(eq(videoShorts.id, short.id));
}

export async function reportShort(input: {
  shortId: string;
  clerkId: string;
  email?: string;
  reason?: string;
}) {
  const short = await requireViewableShort(input.shortId, input.clerkId, input.email);

  const appUser = await getAppUserByClerkId(input.clerkId);
  if (!appUser) throw new Error("Unauthorized");

  try {
    await db.insert(videoShortReports).values({
      shortId: short.id,
      userId: appUser.id,
      reason: input.reason?.trim() ?? "",
    });
  } catch {
    // Already reported by this user.
  }

  return { reported: true };
}

export async function getShortForViewer(
  shortId: string,
  viewerClerkId?: string | null,
  viewerEmail?: string
): Promise<VideoShort | null> {
  const row = await getShortById(shortId);
  if (!row) return null;

  const canView = await canViewShort(row, viewerClerkId ?? null, viewerEmail);
  if (!canView) return null;

  const churchName =
    row.contentScope === "platform_public"
      ? "FaithSouls"
      : ((await getChurchById(row.churchId ?? ""))?.name ?? "Church");
  const creators = await loadCreatorsMap([row.userId]);
  let likedByMe = false;
  let canManage = false;
  if (viewerClerkId) {
    const appUser = await getAppUserByClerkId(viewerClerkId);
    if (appUser) {
      const [like] = await db
        .select()
        .from(videoShortLikes)
        .where(
          and(
            eq(videoShortLikes.shortId, row.id),
            eq(videoShortLikes.userId, appUser.id)
          )
        )
        .limit(1);
      likedByMe = Boolean(like);
      canManage =
        row.userId === appUser.id ||
        (await userCanManageShortRecord(viewerClerkId, viewerEmail, row));
    }
  }

  return mapShortRow(
    row,
    creators.get(row.userId) ?? {
      id: row.userId,
      firstName: "",
      lastName: "",
      displayName: "Member",
      photoUrl: null,
    },
    churchName,
    likedByMe,
    canManage
  );
}
