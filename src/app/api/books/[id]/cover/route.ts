import { NextResponse } from "next/server";

import { resolveBookAdminScope, scopeAllowsBook } from "@/lib/books/admin-scope";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import { getBookById, updateBookCover } from "@/lib/postgres/books";
import { isSubscriptionLimitError } from "@/lib/subscription/subscription-server";
import {
  deleteStoredMediaUrls,
  uploadPublicObject,
} from "@/lib/storage/object-storage";
import {
  imageExtensionMatches,
  sniffObjectSignature,
} from "@/lib/storage/stored-object-rules";
import { MAX_IMAGE_SIZE_BYTES, validateImageFile } from "@/lib/upload-limits";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const authUser = await verifyBearerToken(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const scope = await resolveBookAdminScope(authUser.uid);
  if (!scope) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const book = await getBookById(id);
  if (!book || !scopeAllowsBook(scope, book)) {
    return NextResponse.json({ error: "Book not found." }, { status: 404 });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Cover image is required." }, { status: 400 });
  }

  const validationError = validateImageFile(file);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length < 1 || buffer.length > MAX_IMAGE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "Cover image must be 2 MB or smaller" },
        { status: 400 }
      );
    }
    const sniffed = sniffObjectSignature(buffer);
    if (!sniffed || sniffed.purpose !== "image") {
      return NextResponse.json(
        { error: "Cover must be a valid JPEG, PNG, WebP, GIF, or AVIF image" },
        { status: 400 }
      );
    }
    if (!imageExtensionMatches(file.name, sniffed.extension)) {
      return NextResponse.json(
        { error: "Cover file extension does not match the image content." },
        { status: 400 }
      );
    }
    const uploaded = await uploadPublicObject({
      kind: "book",
      entityId: book.id,
      ext: sniffed.extension,
      body: buffer,
      contentType: sniffed.mimeType,
      filename: file.name,
      churchId: book.churchId,
      clerkId: authUser.uid,
    });

    await deleteStoredMediaUrls(book.coverImageUrl);
    await updateBookCover(book.id, uploaded.publicUrl);
    return NextResponse.json({ url: uploaded.publicUrl });
  } catch (error) {
    if (isSubscriptionLimitError(error)) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }
}
