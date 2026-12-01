const EMAIL_REGEX = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function sanitizeEmailRecipients(input: string | string[]): {
  recipients: string[];
  error?: string;
} {
  const list = Array.isArray(input) ? input : [input];
  const recipients: string[] = [];

  for (const raw of list) {
    const value = raw?.trim() ?? "";
    if (!value) continue;
    if (/[\r\n,]/.test(value)) {
      return { recipients: [], error: "Invalid recipient" };
    }
    if (!EMAIL_REGEX.test(value) || (value.match(/@/g) ?? []).length !== 1) {
      return { recipients: [], error: "Invalid recipient" };
    }
    recipients.push(value);
  }

  if (recipients.length === 0) {
    return { recipients: [], error: "No valid recipients" };
  }

  return { recipients };
}
