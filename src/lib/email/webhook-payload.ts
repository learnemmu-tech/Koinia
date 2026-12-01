export type ParsedResendWebhook = {
  eventType: string;
  providerMessageId?: string;
  createdAt?: string;
};

type ResendWebhookBody = {
  type?: string;
  created_at?: string;
  data?: {
    email_id?: string;
    to?: string[];
  };
};

export function parseResendWebhookPayload(payload: string): ParsedResendWebhook | null {
  try {
    const body = JSON.parse(payload) as ResendWebhookBody;
    const eventType = body.type?.trim();
    if (!eventType) return null;
    const providerMessageId = body.data?.email_id?.trim();
    return {
      eventType,
      providerMessageId: providerMessageId || undefined,
      createdAt: body.created_at?.trim() || undefined,
    };
  } catch {
    return null;
  }
}

export function resendWebhookDedupeId(input: {
  svixId?: string | null;
  eventType: string;
  providerMessageId?: string;
  createdAt?: string;
}): string {
  const svixId = input.svixId?.trim();
  if (svixId) return svixId;
  return `${input.eventType}:${input.providerMessageId ?? "none"}:${input.createdAt ?? "unknown"}`;
}

export function providerErrorForEmailStatus(status: string): string | undefined {
  if (status === "bounced" || status === "failed") {
    return "Delivery unsuccessful";
  }
  if (status === "complained") {
    return "Recipient marked as spam";
  }
  return undefined;
}
