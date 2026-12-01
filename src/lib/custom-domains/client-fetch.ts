export type ChurchDomainJson = Record<string, unknown>;

/** Connect runs only from an explicit Connect click, never from typing. */
export function shouldStartCustomDomainConnect(
  source: "input-change" | "connect-click"
): boolean {
  return source === "connect-click";
}

export type ParsedChurchDomainResponse = {
  httpOk: boolean;
  status: number;
  body: ChurchDomainJson;
  empty: boolean;
  parseFailed: boolean;
};

export function parseChurchDomainResponseText(
  status: number,
  httpOk: boolean,
  text: string
): ParsedChurchDomainResponse {
  const trimmed = text.trim();
  if (!trimmed) {
    return { httpOk, status, body: {}, empty: true, parseFailed: false };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { httpOk: false, status, body: {}, empty: false, parseFailed: true };
    }
    return {
      httpOk,
      status,
      body: parsed as ChurchDomainJson,
      empty: false,
      parseFailed: false,
    };
  } catch {
    return { httpOk: false, status, body: {}, empty: false, parseFailed: true };
  }
}

export async function readChurchDomainResponse(
  response: Response
): Promise<ParsedChurchDomainResponse> {
  const text = await response.text();
  return parseChurchDomainResponseText(response.status, response.ok, text);
}

export function churchDomainRequestError(
  parsed: ParsedChurchDomainResponse,
  fallback: string
): string | null {
  const serverError =
    typeof parsed.body.error === "string" && parsed.body.error.trim()
      ? parsed.body.error.trim()
      : null;
  if (serverError) return serverError;
  if (!parsed.httpOk || parsed.parseFailed || parsed.empty) return fallback;
  return null;
}

export function churchDomainSuccessToast(parsed: ParsedChurchDomainResponse): {
  kind: "success" | "warning" | "none";
  message?: string;
} {
  if (churchDomainRequestError(parsed, "x")) return { kind: "none" };
  const warning = parsed.body.warning;
  if (typeof warning === "string" && warning.trim()) {
    return { kind: "warning", message: warning.trim() };
  }
  return { kind: "success" };
}

/** One user-facing message per Connect attempt. */
export function churchDomainNotifyPlan(parsed: ParsedChurchDomainResponse): {
  error: string | null;
  success: boolean;
  warning: string | null;
} {
  const error = churchDomainRequestError(parsed, "Unable to update the domain.");
  if (error) return { error, success: false, warning: null };
  const toast = churchDomainSuccessToast(parsed);
  return {
    error: null,
    success: toast.kind === "success",
    warning: toast.kind === "warning" ? toast.message ?? null : null,
  };
}
