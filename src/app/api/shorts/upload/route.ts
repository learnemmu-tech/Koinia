import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { verifyBearerToken } from "@/lib/email/verify-auth";
import { rateLimitUploadRequest } from "@/lib/rate-limit";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import {
  getShortById,
  setShortThumbnailUrl,
  shortStoragePathPrefix,
  userCanManageShortRecord,
} from "@/lib/postgres/shorts";
import { userCanAccessChurchContent } from "@/lib/postgres/session";
import { isSubscriptionLimitError } from "@/lib/subscription/subscription-server";
import { TRIAL_EXPIRED_MESSAGE } from "@/lib/subscription/trial";
import { MAX_SHORT_THUMBNAIL_BYTES } from "@/types/video-short";
import {
  createShortSignedUpload,
  getPublicStorageUrl,
  isOwnedShortObjectKey,
  uploadShortObject,
} from "@/lib/storage/object-storage";
import {
  recordReadyChurchMedia,
  syncShortStoredObjectVisibility,
} from "@/lib/storage/stored-objects";
import { readObjectPrefix } from "@/lib/storage/s3";

const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);

/** JSON sign/complete calls are short. Thumbnail bytes may also go through this route. */
export const maxDuration = 60;

function getExtension(mimeType: string, fileName: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  if (map[mimeType]) return map[mimeType]!;
  const fromName = fileName.split(".").pop()?.toLowerCase();
  return fromName ?? "bin";
}

async function authorizeUpload(request: NextRequest, shortId: string) {
  const verified = await verifyBearerToken(request);
  if (!verified) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  if (!shortId || !/^[a-zA-Z0-9-]+$/.test(shortId)) {
    return { error: NextResponse.json({ error: "Invalid shortId" }, { status: 400 }) };
  }

  const short = await getShortById(shortId);
  if (!short) {
    return { error: NextResponse.json({ error: "Short not found" }, { status: 404 }) };
  }

  const appUser = await getAppUserByClerkId(verified.uid);
  if (!appUser) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const isOwner = short.userId === appUser.id;
  const isAdmin = await userCanManageShortRecord(
    verified.uid,
    verified.email,
    short
  );
  if (!isOwner && !isAdmin) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  if (short.contentScope === "platform_public") {
    try {
      const { assertPlatformSuperAdminApiMutation } = await import(
        "@/lib/auth/require-platform-super-admin"
      );
      await assertPlatformSuperAdminApiMutation({
        clerkId: verified.uid,
        operation: "platform_short_upload",
        request,
      });
    } catch (error) {
      const { StepUpRequiredError } = await import("@/lib/security/step-up");
      if (error instanceof StepUpRequiredError) {
        return {
          error: NextResponse.json(
            { error: error.message, code: "step_up_required" },
            { status: 403 }
          ),
        };
      }
      return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
  }

  if (short.contentScope !== "platform_public" && short.churchId) {
    const allowed = await userCanAccessChurchContent(
      verified.uid,
      verified.email,
      short.churchId
    );
    if (!allowed) {
      return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
  }

  if (short.contentScope !== "platform_public") {
    const { assertSubscriptionWritable } = await import(
      "@/lib/subscription/subscription-server"
    );
    const organizationId = short.organizationId?.trim();
    if (!organizationId) {
      return {
        error: NextResponse.json({ error: TRIAL_EXPIRED_MESSAGE }, { status: 403 }),
      };
    }
    try {
      await assertSubscriptionWritable(organizationId);
    } catch (error) {
      if (isSubscriptionLimitError(error)) {
        return {
          error: NextResponse.json({ error: error.message }, { status: 403 }),
        };
      }
      throw error;
    }
  }

  return { short, clerkId: verified.uid };
}

function storagePathPrefixForShort(short: Awaited<ReturnType<typeof getShortById>>) {
  if (!short) throw new Error("Short not found.");
  return shortStoragePathPrefix(short);
}

function validateThumbnailFile(input: {
  mimeType: string;
  fileName: string;
  size: number;
}) {
  const ext = getExtension(input.mimeType, input.fileName);
  const isImage =
    IMAGE_MIME_TYPES.has(input.mimeType) || IMAGE_EXTENSIONS.has(ext);
  if (!isImage) {
    return { error: "Cover image must be JPG, PNG, or WebP." };
  }
  if (input.size > MAX_SHORT_THUMBNAIL_BYTES) {
    return { error: "Cover image must be 2 MB or smaller." };
  }
  return { ext };
}

function looksLikeThumbnail(buffer: Buffer): boolean {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return true;
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return true;
  }
  return (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

async function finalizeThumbnail(input: {
  short: NonNullable<Awaited<ReturnType<typeof getShortById>>>;
  publicUrl: string;
}) {
  await setShortThumbnailUrl(input.short.id, input.publicUrl);
  await syncShortStoredObjectVisibility({
    videoUrl: input.short.videoUrl,
    thumbnailUrl: input.publicUrl,
    published:
      Boolean(input.short.publishedAt) && input.short.moderationStatus === "published",
    visibility: input.short.visibility,
  });
}

export async function POST(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const shortId = searchParams.get("shortId")?.trim() ?? "";
    const auth = await authorizeUpload(request, shortId);
    if ("error" in auth) return auth.error;
    if (searchParams.get("slot") !== "thumbnail") {
      return NextResponse.json(
        {
          error:
            "Shorts now use an external video URL. Video file uploads are no longer accepted.",
        },
        { status: 400 }
      );
    }
    const uploadLimit = await rateLimitUploadRequest(auth.clerkId);
    if (!uploadLimit.allowed) {
      return NextResponse.json({ error: "Too many uploads." }, { status: 429 });
    }
    const { short } = auth;

    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => null)) as {
        action?: string;
        contentType?: string;
        fileName?: string;
        size?: number;
        objectKey?: string;
      } | null;

      if (body?.action === "complete") {
        const objectKey = body.objectKey?.trim() ?? "";
        if (
          !isOwnedShortObjectKey({
            objectKey,
            churchId: storagePathPrefixForShort(short),
            shortId: short.id,
            slot: "thumbnail",
          })
        ) {
          return NextResponse.json({ error: "Invalid upload path." }, { status: 400 });
        }

        const prefix = await readObjectPrefix(objectKey, 16);
        if (!looksLikeThumbnail(prefix)) {
          return NextResponse.json(
            { error: "Cover image must be JPG, PNG, or WebP." },
            { status: 400 }
          );
        }

        const publicUrl = getPublicStorageUrl(objectKey);
        if (short.churchId) {
          await recordReadyChurchMedia({
            churchId: short.churchId,
            clerkId: auth.clerkId,
            objectKey,
            filename: body.fileName || objectKey,
            mimeType: body.contentType || "application/octet-stream",
            extension: objectKey.split(".").pop() || "bin",
            purpose: "image",
            visibility: "private",
          });
        }
        await finalizeThumbnail({ short, publicUrl });

        return NextResponse.json({
          success: true,
          url: publicUrl,
          objectKey,
        });
      }

      const mimeType = body?.contentType?.trim() ?? "";
      const fileName = body?.fileName?.trim() ?? "upload";
      const size = typeof body?.size === "number" ? body.size : 0;
      const validated = validateThumbnailFile({ mimeType, fileName, size });
      if ("error" in validated && validated.error) {
        return NextResponse.json({ error: validated.error }, { status: 400 });
      }

      const signed = await createShortSignedUpload({
        churchId: storagePathPrefixForShort(short),
        shortId: short.id,
        slot: "thumbnail",
        ext: validated.ext!,
        contentType: mimeType || "application/octet-stream",
      });

      return NextResponse.json({
        success: true,
        mode: "signed",
        signedUrl: signed.signedUrl,
        token: signed.token,
        objectKey: signed.objectKey,
        publicUrl: signed.publicUrl,
      });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("FormData")) {
        return NextResponse.json(
          {
            error:
              "Upload payload was too large or incomplete. Try a smaller image and retry.",
          },
          { status: 413 }
        );
      }
      throw error;
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const validated = validateThumbnailFile({
      mimeType: file.type,
      fileName: file.name,
      size: file.size,
    });
    if ("error" in validated && validated.error) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!looksLikeThumbnail(buffer)) {
      return NextResponse.json(
        { error: "Cover image must be JPG, PNG, or WebP." },
        { status: 400 }
      );
    }

    const uploaded = await uploadShortObject({
      churchId: storagePathPrefixForShort(short),
      shortId: short.id,
      slot: "thumbnail",
      ext: validated.ext!,
      body: buffer,
      contentType: file.type || "application/octet-stream",
      trackChurchId: short.churchId,
      clerkId: auth.clerkId,
      filename: file.name,
    });

    await finalizeThumbnail({
      short,
      publicUrl: uploaded.publicUrl,
    });

    return NextResponse.json({
      success: true,
      url: uploaded.publicUrl,
      objectKey: uploaded.objectKey,
      size: buffer.length,
    });
  } catch (error) {
    console.error("[shorts/upload]", error);
    const message = error instanceof Error ? error.message : "";
    const isSizeError = /maximum allowed size|exceeds the Supabase Storage/i.test(
      message
    );
    return NextResponse.json(
      {
        error: isSizeError
          ? "File exceeds the maximum allowed size."
          : "Upload failed.",
      },
      { status: isSizeError ? 413 : 500 }
    );
  }
}
