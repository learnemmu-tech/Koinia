import { NextResponse } from "next/server";

import { verifyBearerToken } from "@/lib/email/verify-auth";
import { fetchShortProviderThumbnail } from "@/lib/media/short-provider-thumbnail";
import { parseExternalVideoUrl } from "@/lib/media-url-validation";

export async function GET(request: Request) {
  const verified = await verifyBearerToken(request);
  if (!verified) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const raw = new URL(request.url).searchParams.get("url")?.trim() ?? "";
  const parsed = parseExternalVideoUrl(raw, "short");
  if (!parsed) {
    return NextResponse.json(
      { error: "Enter a supported Short or Reel URL." },
      { status: 400 }
    );
  }

  const thumbnailUrl = await fetchShortProviderThumbnail(parsed.canonicalUrl);
  return NextResponse.json({
    provider: parsed.provider,
    thumbnailUrl,
  });
}
