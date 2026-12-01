import "server-only";

import type { ReactElement } from "react";
import { render } from "@react-email/render";

import { emailConfig, isEmailConfigured, resolveIdentity } from "./config";
import { getResendClient } from "./client";
import {
  findEmailByIdempotencyKey,
  insertEmailLog,
  markEmailFailed,
  markEmailSubmitted,
} from "./email-log";
import {
  DEFAULT_EMAIL_IDENTITY,
  identityForTemplate,
  resendSenderPayload,
  type EmailIdentityKey,
} from "./identities";
import type { SendEmailResult } from "./types";
import { sanitizeEmailRecipients } from "./validate-recipient";

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 750;

function isTransientError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("rate limit") ||
    lower.includes("timeout") ||
    lower.includes("temporarily") ||
    lower.includes("503") ||
    lower.includes("502")
  );
}

function formatResendError(error: {
  message?: string;
  statusCode?: number | null;
}): string {
  const message = error.message?.trim() || "Unknown Resend error";

  if (
    error.statusCode === 403 &&
    message.includes("only send testing emails to your own email address")
  ) {
    return "Resend sandbox can only deliver to the account owner until the sending domain is verified.";
  }

  if (error.statusCode === 422) {
    return `Resend rejected the message (422). Check the sender identity for ${emailConfig.sendingDomain}.`;
  }

  return message.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]");
}

function getReactTemplateLabel(element: ReactElement): string {
  const type = element.type;
  if (typeof type === "function") {
    return type.name || "EmailTemplate";
  }
  if (typeof type === "string") {
    return type;
  }
  return "EmailTemplate";
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendEmail(input: {
  to: string | string[];
  subject: string;
  react: ReactElement;
  replyTo?: string;
  identity?: EmailIdentityKey;
  templateId?: string;
  userId?: string;
  organizationId?: string;
  churchId?: string;
  idempotencyKey?: string;
}): Promise<SendEmailResult> {
  const parsed = sanitizeEmailRecipients(input.to);
  if (parsed.error) {
    return { success: false, error: parsed.error };
  }

  if (input.idempotencyKey) {
    const existing = await findEmailByIdempotencyKey(input.idempotencyKey);
    if (existing?.status === "submitted" || existing?.status === "delivered") {
      return {
        success: true,
        id: existing.providerMessageId ?? existing.id,
        status: existing.status === "delivered" ? "delivered" : "submitted",
      };
    }
    if (existing?.status === "queued") {
      return { success: false, error: "Email send already in progress" };
    }
  }

  if (!isEmailConfigured()) {
    console.warn("[email] RESEND_API_KEY is not configured — skipping send.");
    return { success: false, error: "Email service not configured" };
  }

  const client = getResendClient();
  if (!client) {
    return { success: false, error: "Email client unavailable" };
  }

  const identityKey =
    input.identity ?? identityForTemplate(input.templateId) ?? DEFAULT_EMAIL_IDENTITY;
  const identity = resolveIdentity(identityKey);
  const sender = resendSenderPayload(identity);
  const from = sender.from;
  const replyTo = input.replyTo ?? sender.replyTo ?? emailConfig.replyTo;
  const template = input.templateId ?? getReactTemplateLabel(input.react);
  const recipient = parsed.recipients[0];

  let logId: string | undefined;
  try {
    const log = await insertEmailLog({
      recipient,
      sender: from,
      subject: input.subject,
      templateId: template,
      identityKey,
      userId: input.userId,
      organizationId: input.organizationId,
      churchId: input.churchId,
      idempotencyKey: input.idempotencyKey,
      status: "queued",
    });
    logId = log?.id;
  } catch (error) {
    if (input.idempotencyKey) {
      const existing = await findEmailByIdempotencyKey(input.idempotencyKey);
      if (existing?.providerMessageId) {
        return {
          success: true,
          id: existing.providerMessageId,
          status: "submitted",
        };
      }
    }
    console.error("[email] failed to persist email log", {
      error: error instanceof Error ? error.message : "unknown",
    });
  }

  let lastError = "Unknown email error";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const html = await render(input.react);
      const text = await render(input.react, { plainText: true });

      console.info("[email] Resend send attempt", {
        attempt,
        identity: identityKey,
        template,
        recipientCount: parsed.recipients.length,
        htmlLength: html.length,
        textLength: text.length,
      });

      const { data, error } = await client.emails.send({
        from,
        to: parsed.recipients,
        subject: input.subject,
        html,
        text,
        replyTo,
      });

      if (error) {
        lastError = formatResendError(error);
        if (attempt < MAX_ATTEMPTS && isTransientError(lastError)) {
          await sleep(RETRY_DELAY_MS * attempt);
          continue;
        }
        console.error("[email] Resend submission failed", {
          identity: identityKey,
          template,
        });
        if (logId) await markEmailFailed(logId, lastError);
        return { success: false, error: lastError, from };
      }

      if (logId && data?.id) {
        await markEmailSubmitted(logId, data.id);
      }

      console.info("[email] Resend accepted", {
        id: data?.id,
        identity: identityKey,
        template,
        status: "submitted",
      });

      return { success: true, id: data?.id, status: "submitted", from };
    } catch (error) {
      lastError =
        error instanceof Error ? error.message : "Failed to send email";
      console.error(`[email] Attempt ${attempt} failed`);

      if (attempt < MAX_ATTEMPTS && isTransientError(lastError)) {
        await sleep(RETRY_DELAY_MS * attempt);
        continue;
      }
    }
  }

  if (logId) await markEmailFailed(logId, lastError);
  return { success: false, error: lastError, from };
}
