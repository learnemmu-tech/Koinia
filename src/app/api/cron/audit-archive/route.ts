import { timingSafeEqual } from "crypto";

import { NextResponse } from "next/server";

import { exportAuditArchive } from "@/lib/security/audit-archive";

function authorizedCron(secret: string, authorization: string | null): boolean {
  if (!authorization) return false;
  const expected = `Bearer ${secret}`;
  const left = Buffer.from(authorization);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !authorizedCron(secret, request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await exportAuditArchive();
    return NextResponse.json(result);
  } catch (error) {
    console.error(
      "[cron/audit-archive]",
      error instanceof Error ? error.message : "export failed"
    );
    return NextResponse.json(
      { error: "Audit archive export failed." },
      { status: 500 }
    );
  }
}
