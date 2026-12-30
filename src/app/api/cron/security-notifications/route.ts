import { timingSafeEqual } from "crypto";

import { NextResponse } from "next/server";

import { recoverMissingSecurityNotifications } from "@/lib/security/notification-outbox";
import { processSecurityNotificationOutbox } from "@/lib/security/notification-worker";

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
    const recovered = await recoverMissingSecurityNotifications();
    const result = await processSecurityNotificationOutbox({
      workerId: "cron.security-notifications",
    });
    return NextResponse.json({ ...result, recovered });
  } catch (error) {
    console.error(
      "[cron/security-notifications]",
      error instanceof Error ? error.message : "processing failed"
    );
    return NextResponse.json(
      { error: "Security notification processing failed." },
      { status: 500 }
    );
  }
}
