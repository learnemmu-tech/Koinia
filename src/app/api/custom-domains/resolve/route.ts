import { NextResponse } from "next/server";

import { clientIpFromRequest } from "@/lib/audit/record-client-connection";
import { findActiveDomainByHostname } from "@/lib/custom-domains/domain-service";
import { parseCustomerHostname, stripPort } from "@/lib/custom-domains/hostname";
import { rateLimitDomainResolve } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const limited = await rateLimitDomainResolve(clientIpFromRequest(request) ?? "unknown");
  if (!limited.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const hostname = stripPort(new URL(request.url).searchParams.get("hostname") ?? "");
  const parsed = parseCustomerHostname(hostname);
  if (!parsed.ok) {
    return NextResponse.json({ error: "Unknown hostname." }, { status: 404 });
  }

  const row = await findActiveDomainByHostname(parsed.hostname);
  if (!row) {
    return NextResponse.json({ error: "Unknown hostname." }, { status: 404 });
  }

  return NextResponse.json({
    hostname: row.hostname,
    slug: row.slug,
    status: "active",
    primaryHostname: row.primaryHostname,
  });
}
