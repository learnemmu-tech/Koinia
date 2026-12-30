import "server-only";

import { eq, like, or } from "drizzle-orm";

import { db } from "@/db";
import {
  articles,
  books,
  churchGroups,
  churchVideos,
  churches,
  churchDonationMethods,
  donationCampaigns,
  events,
  organizations,
  sermons,
  songs,
  storedObjects,
  users,
  churchWebsites,
} from "@/db/schema";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import {
  userCanAccessChurchContent,
  userCanManageChurch,
  userCanReviewChurchMemberships,
} from "@/lib/postgres/session";
import { canViewShort, getShortById, userCanManageShortRecord } from "@/lib/postgres/shorts";
import { getStorageObjectKeyFromUrl } from "@/lib/storage/object-storage";
import {
  parseShortObjectKey,
  profileObjectReadAllowed,
  publicFileAllowed,
} from "@/lib/storage/stored-object-rules";

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

function urlReferencesKey(url: string | null | undefined, objectKey: string): boolean {
  return getStorageObjectKeyFromUrl(url) === objectKey;
}

async function viewerFromRequest(request: Request) {
  return verifyBearerToken(request);
}

async function churchMemberCanRead(
  request: Request,
  churchId: string | null | undefined
): Promise<boolean> {
  if (!churchId) return false;
  const viewer = await viewerFromRequest(request);
  if (!viewer) return false;
  return userCanAccessChurchContent(viewer.uid, viewer.email, churchId);
}

async function authorizeShortObject(
  request: Request,
  objectKey: string
): Promise<boolean | null> {
  const parsed = parseShortObjectKey(objectKey);
  if (!parsed) return null;
  const short = await getShortById(parsed.shortId);
  if (!short) return false;

  const storedUrl = parsed.slot === "video" ? short.videoUrl : short.thumbnailUrl;
  const storedKey = getStorageObjectKeyFromUrl(storedUrl);
  if (storedKey && storedKey !== objectKey) return false;

  const viewer = await viewerFromRequest(request);
  if (storedKey) {
    return canViewShort(short, viewer?.uid ?? null, viewer?.email);
  }

  if (!viewer) return false;
  const appUser = await getAppUserByClerkId(viewer.uid);
  if (appUser?.id === short.userId) return true;
  return userCanManageShortRecord(viewer.uid, viewer.email, short);
}

async function authorizeLegacyObject(
  request: Request,
  objectKey: string
): Promise<boolean> {
  const needle = `%${escapeLike(objectKey)}%`;

  const songRows = await db
    .select({
      churchId: songs.churchId,
      published: songs.published,
      imageUrl: songs.imageUrl,
      audioUrl: songs.audioUrl,
    })
    .from(songs)
    .where(or(like(songs.imageUrl, needle), like(songs.audioUrl, needle)))
    .limit(8);
  for (const row of songRows) {
    if (!urlReferencesKey(row.imageUrl, objectKey) && !urlReferencesKey(row.audioUrl, objectKey)) {
      continue;
    }
    if (row.published) return true;
    return churchMemberCanRead(request, row.churchId);
  }

  const sermonRows = await db
    .select({
      churchId: sermons.churchId,
      published: sermons.isPublished,
      coverImage: sermons.coverImage,
      audioUrl: sermons.audioUrl,
    })
    .from(sermons)
    .where(or(like(sermons.coverImage, needle), like(sermons.audioUrl, needle)))
    .limit(8);
  for (const row of sermonRows) {
    if (
      !urlReferencesKey(row.coverImage, objectKey) &&
      !urlReferencesKey(row.audioUrl, objectKey)
    ) {
      continue;
    }
    if (row.published) return true;
    return churchMemberCanRead(request, row.churchId);
  }

  const articleRows = await db
    .select({
      churchId: articles.churchId,
      published: articles.isPublished,
      coverImage: articles.coverImage,
      authorImage: articles.authorImage,
    })
    .from(articles)
    .where(or(like(articles.coverImage, needle), like(articles.authorImage, needle)))
    .limit(8);
  for (const row of articleRows) {
    if (
      !urlReferencesKey(row.coverImage, objectKey) &&
      !urlReferencesKey(row.authorImage, objectKey)
    ) {
      continue;
    }
    if (row.published) return true;
    return churchMemberCanRead(request, row.churchId);
  }

  const eventRows = await db
    .select({
      churchId: events.churchId,
      status: events.status,
      bannerImage: events.bannerImage,
    })
    .from(events)
    .where(like(events.bannerImage, needle))
    .limit(8);
  for (const row of eventRows) {
    if (!urlReferencesKey(row.bannerImage, objectKey)) continue;
    if (row.status === "published") return true;
    return churchMemberCanRead(request, row.churchId);
  }

  const donationRows = await db
    .select({
      churchId: donationCampaigns.churchId,
      status: donationCampaigns.status,
      bannerImage: donationCampaigns.bannerImage,
    })
    .from(donationCampaigns)
    .where(like(donationCampaigns.bannerImage, needle))
    .limit(8);
  for (const row of donationRows) {
    if (!urlReferencesKey(row.bannerImage, objectKey)) continue;
    if (row.status === "active") return true;
    return churchMemberCanRead(request, row.churchId);
  }

  const bookRows = await db
    .select({
      churchId: books.churchId,
      status: books.status,
      visibility: books.visibility,
      coverImageUrl: books.coverImageUrl,
    })
    .from(books)
    .where(like(books.coverImageUrl, needle))
    .limit(8);
  for (const row of bookRows) {
    if (!urlReferencesKey(row.coverImageUrl, objectKey)) continue;
    if (row.status === "published" && row.visibility === "public") return true;
    return churchMemberCanRead(request, row.churchId);
  }

  const videoRows = await db
    .select({
      churchId: churchVideos.churchId,
      published: churchVideos.published,
      thumbnailUrl: churchVideos.thumbnailUrl,
    })
    .from(churchVideos)
    .where(like(churchVideos.thumbnailUrl, needle))
    .limit(8);
  for (const row of videoRows) {
    if (!urlReferencesKey(row.thumbnailUrl, objectKey)) continue;
    if (row.published) return true;
    return churchMemberCanRead(request, row.churchId);
  }

  const churchRows = await db
    .select({
      id: churches.id,
      isActive: churches.isActive,
      logoUrl: churches.logoUrl,
      bannerUrl: churches.bannerUrl,
    })
    .from(churches)
    .where(or(like(churches.logoUrl, needle), like(churches.bannerUrl, needle)))
    .limit(8);
  for (const row of churchRows) {
    if (!urlReferencesKey(row.logoUrl, objectKey) && !urlReferencesKey(row.bannerUrl, objectKey)) {
      continue;
    }
    if (row.isActive) return true;
    return churchMemberCanRead(request, row.id);
  }

  const organizationRows = await db
    .select({
      status: organizations.status,
      logoUrl: organizations.logoUrl,
    })
    .from(organizations)
    .where(like(organizations.logoUrl, needle))
    .limit(8);
  for (const row of organizationRows) {
    if (!urlReferencesKey(row.logoUrl, objectKey)) continue;
    return row.status !== "suspended";
  }

  const websiteRows = await db
    .select({
      churchId: churchWebsites.churchId,
      logoUrl: churchWebsites.logoUrl,
      faviconUrl: churchWebsites.faviconUrl,
      ogImageUrl: churchWebsites.ogImageUrl,
      heroImageUrl: churchWebsites.heroImageUrl,
      aboutImageUrl: churchWebsites.aboutImageUrl,
      featuredMinistryImageUrl: churchWebsites.featuredMinistryImageUrl,
      worshipImageUrl: churchWebsites.worshipImageUrl,
      socialPreviewImageUrl: churchWebsites.socialPreviewImageUrl,
    })
    .from(churchWebsites)
    .where(
      or(
        like(churchWebsites.logoUrl, needle),
        like(churchWebsites.faviconUrl, needle),
        like(churchWebsites.ogImageUrl, needle),
        like(churchWebsites.heroImageUrl, needle),
        like(churchWebsites.aboutImageUrl, needle),
        like(churchWebsites.featuredMinistryImageUrl, needle),
        like(churchWebsites.worshipImageUrl, needle),
        like(churchWebsites.socialPreviewImageUrl, needle)
      )
    )
    .limit(8);
  for (const row of websiteRows) {
    const urls = [
      row.logoUrl,
      row.faviconUrl,
      row.ogImageUrl,
      row.heroImageUrl,
      row.aboutImageUrl,
      row.featuredMinistryImageUrl,
      row.worshipImageUrl,
      row.socialPreviewImageUrl,
    ];
    if (!urls.some((url) => urlReferencesKey(url, objectKey))) continue;
    return true;
  }

  const groupRows = await db
    .select({
      churchId: churchGroups.churchId,
      imageUrl: churchGroups.imageUrl,
    })
    .from(churchGroups)
    .where(like(churchGroups.imageUrl, needle))
    .limit(8);
  for (const row of groupRows) {
    if (!urlReferencesKey(row.imageUrl, objectKey)) continue;
    return churchMemberCanRead(request, row.churchId);
  }

  const profileDecision = await authorizeProfileObject(request, objectKey);
  if (profileDecision != null) return profileDecision;

  const onboarding = /^onboarding\/([a-zA-Z0-9_-]+)\//.exec(objectKey);
  if (onboarding?.[1]) {
    const viewer = await viewerFromRequest(request);
    return viewer?.uid === onboarding[1];
  }

  return false;
}

const DONATION_QR_OBJECT_KEY =
  /^churches\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/donation-qr\//i;

export function isDonationQrObjectKey(objectKey: string): boolean {
  return DONATION_QR_OBJECT_KEY.test(objectKey.trim());
}

export async function storedObjectIsDonationQr(
  objectId: string,
  objectKey: string
): Promise<boolean> {
  if (isDonationQrObjectKey(objectKey)) return true;
  const [method] = await db
    .select({ id: churchDonationMethods.id })
    .from(churchDonationMethods)
    .where(eq(churchDonationMethods.qrStoredObjectId, objectId))
    .limit(1);
  return Boolean(method);
}

export async function userCanReadPrivateStoredObject(input: {
  clerkId: string;
  email: string | undefined;
  objectId: string;
  objectKey: string;
  churchId: string;
}): Promise<boolean> {
  if (await storedObjectIsDonationQr(input.objectId, input.objectKey)) {
    return userCanReviewChurchMemberships(
      input.clerkId,
      input.email,
      input.churchId
    );
  }
  if (await userCanAccessChurchContent(input.clerkId, input.email, input.churchId)) {
    return true;
  }
  return userCanManageChurch(input.clerkId, input.email, input.churchId);
}

async function authorizeProfileObject(
  request: Request,
  objectKey: string
): Promise<boolean | null> {
  if (!objectKey.startsWith("profiles/")) return null;
  const needle = `%${escapeLike(objectKey)}%`;
  const profileRows = await db
    .select({ photoUrl: users.photoUrl })
    .from(users)
    .where(like(users.photoUrl, needle))
    .limit(8);
  const isCurrentProfilePhoto = profileRows.some((row) =>
    urlReferencesKey(row.photoUrl, objectKey)
  );
  const viewer = await viewerFromRequest(request);
  return profileObjectReadAllowed({
    objectKey,
    isCurrentProfilePhoto,
    viewerUid: viewer?.uid ?? null,
  });
}

export async function authorizeStorageFileRead(
  request: Request,
  objectKey: string
): Promise<boolean> {
  const shortDecision = await authorizeShortObject(request, objectKey);
  if (shortDecision != null) return shortDecision;

  const profileDecision = await authorizeProfileObject(request, objectKey);
  if (profileDecision != null) return profileDecision;

  const [row] = await db
    .select({
      id: storedObjects.id,
      churchId: storedObjects.churchId,
      status: storedObjects.status,
      visibility: storedObjects.visibility,
      published: storedObjects.published,
      objectKey: storedObjects.objectKey,
    })
    .from(storedObjects)
    .where(eq(storedObjects.objectKey, objectKey))
    .limit(1);

  if (row) {
    if (publicFileAllowed(row)) return true;
    if (row.status !== "ready") return false;
    const viewer = await viewerFromRequest(request);
    if (!viewer) return false;
    return userCanReadPrivateStoredObject({
      clerkId: viewer.uid,
      email: viewer.email,
      objectId: row.id,
      objectKey: row.objectKey,
      churchId: row.churchId,
    });
  }

  if (isDonationQrObjectKey(objectKey)) return false;

  return authorizeLegacyObject(request, objectKey);
}
