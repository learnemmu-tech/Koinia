import {
  SECURITY_METADATA_MAX_ARRAY,
  SECURITY_METADATA_MAX_BYTES,
  SECURITY_METADATA_MAX_DEPTH,
  SECURITY_METADATA_MAX_KEYS,
  SECURITY_METADATA_MAX_STRING,
  SecurityEventError,
} from "./event-types";

const REDACTED = "[redacted]";

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|secret|token|authorization|cookie|session|api[_-]?key|private[_-]?key|access[_-]?key|credential|ciphertext|cipher|webhook[_-]?secret|razorpay[_-]?(key|secret)|clerk[_-]?secret|aws[_-]?(secret|access)|donation[_-]?field[_-]?key|card(number)?|cvv|cvc|pan|otp|pin)/i;

const ACCOUNT_KEY_PATTERN =
  /(account[_-]?number|bank[_-]?account|iban|donor[_-]?account)/i;

const UPI_KEY_PATTERN = /(^upi$|upi[_-]?id|vpa|payee[_-]?vpa)/i;

const EMAIL_KEY_PATTERN = /(^email$|donor[_-]?email|recipient[_-]?email)/i;

const PHONE_KEY_PATTERN = /(phone|mobile|msisdn)/i;

const SECRET_VALUE_PATTERN =
  /(rzp_(live|test)_|sk_(live|test)_|whsec_|rk_(live|test)_|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i;

export function maskBankAccount(value: string): string {
  const digits = value.replace(/\D/g, "");
  const last4 = digits.slice(-4);
  return last4 ? `•••• ${last4}` : REDACTED;
}

export function maskUpiId(value: string): string {
  const trimmed = value.trim();
  const at = trimmed.indexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return REDACTED;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export function maskEmail(value: string): string {
  const trimmed = value.trim();
  const at = trimmed.indexOf("@");
  if (at <= 0) return REDACTED;
  return `${trimmed[0]}***${trimmed.slice(at)}`;
}

export function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  const last4 = digits.slice(-4);
  return last4 ? `•••• ${last4}` : REDACTED;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value == null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function redactScalar(key: string, value: string): string {
  if (SECRET_VALUE_PATTERN.test(value)) return REDACTED;
  if (SENSITIVE_KEY_PATTERN.test(key)) return REDACTED;
  if (ACCOUNT_KEY_PATTERN.test(key)) return maskBankAccount(value);
  if (UPI_KEY_PATTERN.test(key)) return maskUpiId(value);
  if (EMAIL_KEY_PATTERN.test(key)) return maskEmail(value);
  if (PHONE_KEY_PATTERN.test(key)) return maskPhone(value);
  if (/^\d{9,18}$/.test(value.trim()) && ACCOUNT_KEY_PATTERN.test(key)) {
    return maskBankAccount(value);
  }
  if (value.length > SECURITY_METADATA_MAX_STRING) {
    throw new SecurityEventError("Security event metadata string is too large.");
  }
  return value;
}

function redactValue(
  key: string,
  value: unknown,
  depth: number,
  seen: WeakSet<object>
): unknown {
  if (value == null) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new SecurityEventError("Security event metadata contains an invalid number.");
    }
    return value;
  }
  if (typeof value === "string") return redactScalar(key, value);
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "object") {
    throw new SecurityEventError("Security event metadata contains an unsupported value.");
  }
  if (seen.has(value)) {
    throw new SecurityEventError("Security event metadata contains a circular reference.");
  }
  if (depth >= SECURITY_METADATA_MAX_DEPTH) {
    throw new SecurityEventError("Security event metadata is too deeply nested.");
  }
  seen.add(value);

  if (Array.isArray(value)) {
    if (value.length > SECURITY_METADATA_MAX_ARRAY) {
      throw new SecurityEventError("Security event metadata array is too large.");
    }
    return value.map((item, index) =>
      redactValue(`${key}[${index}]`, item, depth + 1, seen)
    );
  }

  if (!isPlainObject(value)) {
    throw new SecurityEventError("Security event metadata contains an unexpected object.");
  }

  const entries = Object.entries(value);
  if (entries.length > SECURITY_METADATA_MAX_KEYS) {
    throw new SecurityEventError("Security event metadata has too many fields.");
  }

  const output: Record<string, unknown> = {};
  for (const [childKey, childValue] of entries) {
    if (SENSITIVE_KEY_PATTERN.test(childKey) && typeof childValue !== "string") {
      output[childKey] = REDACTED;
      continue;
    }
    output[childKey] = redactValue(childKey, childValue, depth + 1, seen);
  }
  return output;
}

export function redactSecurityMetadata(
  metadata: unknown
): Record<string, unknown> {
  if (metadata == null) return {};
  if (!isPlainObject(metadata)) {
    throw new SecurityEventError("Security event metadata must be a plain object.");
  }
  const redacted = redactValue("metadata", metadata, 0, new WeakSet());
  if (!isPlainObject(redacted)) {
    throw new SecurityEventError("Security event metadata must be a plain object.");
  }
  const encoded = JSON.stringify(redacted);
  if (encoded.length > SECURITY_METADATA_MAX_BYTES) {
    throw new SecurityEventError("Security event metadata is too large.");
  }
  return redacted;
}
