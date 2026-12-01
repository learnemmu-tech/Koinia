import { NextResponse } from "next/server";

import {
  processResendWebhookPayload,
  verifyResendWebhookRequest,
} from "@/lib/email/resend-webhook";

export async function POST(request: Request) {
  try {
    if (!process.env.RESEND_WEBHOOK_SECRET?.trim()) {
      console.error("[webhooks/resend] RESEND_WEBHOOK_SECRET is not configured");
      return NextResponse.json(
        { error: "Webhook not configured." },
        { status: 503 }
      );
    }

    const payload = await request.text();
    if (!verifyResendWebhookRequest(payload, request.headers)) {
      return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
    }

    const result = await processResendWebhookPayload(payload, {
      svixId: request.headers.get("svix-id"),
    });
    if (!result.ok) {
      return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
    }

    return NextResponse.json({ received: true, duplicate: Boolean(result.duplicate) });
  } catch (error) {
    console.error(
      "[webhooks/resend]",
      error instanceof Error ? error.message : "webhook failed"
    );
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
