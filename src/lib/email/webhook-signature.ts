import { createHmac, timingSafeEqual } from "crypto";

const MAX_SKEW_SECONDS = 5 * 60;

export function verifyResendWebhookSignature({
  payload,
  svixId,
  svixTimestamp,
  svixSignature,
  secret,
  now = Math.floor(Date.now() / 1000),
}: {
  payload: string;
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
  secret: string;
  now?: number;
}): boolean {
  if (!payload || !svixId || !svixTimestamp || !svixSignature || !secret) {
    return false;
  }

  const timestamp = Number(svixTimestamp);
  if (!Number.isFinite(timestamp)) return false;
  if (Math.abs(now - timestamp) > MAX_SKEW_SECONDS) return false;

  const secretPart = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  let secretBytes: Buffer;
  try {
    secretBytes = Buffer.from(secretPart, "base64");
  } catch {
    return false;
  }
  if (!secretBytes.length) return false;

  const signedContent = `${svixId}.${svixTimestamp}.${payload}`;
  const expected = createHmac("sha256", secretBytes)
    .update(signedContent)
    .digest("base64");

  return svixSignature.split(" ").some((entry) => {
    const [, hash] = entry.split(",");
    if (!hash) return false;
    const expectedBuffer = Buffer.from(expected);
    const actualBuffer = Buffer.from(hash);
    return (
      expectedBuffer.length === actualBuffer.length &&
      timingSafeEqual(expectedBuffer, actualBuffer)
    );
  });
}
