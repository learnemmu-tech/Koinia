import { NextResponse } from "next/server";
import { z } from "zod";

import { verifyBearerToken } from "@/lib/email/verify-auth";
import {
  addChurchCustomDomain,
  disconnectChurchCustomDomain,
  listChurchCustomDomains,
  refreshChurchCustomDomain,
  setPrimaryChurchCustomDomain,
  verifyChurchCustomDomain,
} from "@/lib/custom-domains/domain-service";
import { userCanManageChurch } from "@/lib/postgres/session";
import { getChurchRowById } from "@/lib/postgres/tenants";
import { rateLimitCustomDomain } from "@/lib/rate-limit";
import { publicChurchDomainStorageError } from "@/lib/custom-domains/hostname";
import { buildChurchWebsiteUrl } from "@/lib/templates/paths";

const querySchema = z.object({
  churchId: z.string().uuid(),
});

const bodySchema = z.object({
  action: z.enum(["add", "verify", "refresh", "primary", "disconnect"]),
  churchId: z.string().uuid(),
  domainId: z.string().uuid().optional(),
  hostname: z.string().trim().min(1).max(253).optional(),
});

async function authorize(uid: string, email: string | undefined, churchId: string) {
  return userCanManageChurch(uid, email, churchId);
}

export async function GET(request: Request) {
  try {
  const authUser = await verifyBearerToken(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = querySchema.safeParse({
    churchId: new URL(request.url).searchParams.get("churchId"),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "churchId is required." }, { status: 400 });
  }

  const allowed = await authorize(authUser.uid, authUser.email, parsed.data.churchId);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const church = await getChurchRowById(parsed.data.churchId);
  const domains = await listChurchCustomDomains(parsed.data.churchId);
  return NextResponse.json({
    faithsoulsUrl: church?.slug ? buildChurchWebsiteUrl(church.slug) : null,
    domains,
  });
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code ?? "")
        : "";
    console.error("[church-domains] GET failed", code || "unknown");
    return NextResponse.json(
      { error: publicChurchDomainStorageError(error) },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
  const authUser = await verifyBearerToken(request);
  if (!authUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = await rateLimitCustomDomain(authUser.uid);
  if (!limited.allowed) {
    return NextResponse.json({ error: "Too many domain requests." }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const allowed = await authorize(authUser.uid, authUser.email, parsed.data.churchId);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { action, churchId, domainId, hostname } = parsed.data;

  if (action === "add") {
    if (!hostname) {
      return NextResponse.json({ error: "hostname is required." }, { status: 400 });
    }
    const result = await addChurchCustomDomain(churchId, hostname);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      domain: result.domain,
      existing: result.existing,
      companionError: result.companionError ?? null,
    });
  }

  if (!domainId) {
    return NextResponse.json({ error: "domainId is required." }, { status: 400 });
  }

  if (action === "refresh") {
    const result = await refreshChurchCustomDomain(churchId, domainId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ domain: result.domain });
  }

  if (action === "verify") {
    const result = await verifyChurchCustomDomain(churchId, domainId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ domain: result.domain });
  }

  if (action === "primary") {
    const result = await setPrimaryChurchCustomDomain(churchId, domainId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ domains: result.domains });
  }

  const result = await disconnectChurchCustomDomain(churchId, domainId);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ disconnected: true });
  } catch {
    return NextResponse.json({ error: "Unable to update the domain." }, { status: 500 });
  }
}
