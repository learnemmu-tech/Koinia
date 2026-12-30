import "server-only";

import { cookies } from "next/headers";
import { auth, verifyToken } from "@clerk/nextjs/server";

import {
  readFactorVerificationAge,
  type FactorVerificationAge,
} from "@/lib/security/step-up-policy";

export type RequestIdentity = {
  uid: string;
  email: string | undefined;
  source: "bearer" | "cookie" | "session";
  factorVerificationAge: FactorVerificationAge | null;
};

export class AuthContextConflictError extends Error {
  constructor(message = "Conflicting authentication credentials.") {
    super(message);
    this.name = "AuthContextConflictError";
  }
}

function emailFromClaims(claims: unknown): string | undefined {
  if (!claims || typeof claims !== "object") return undefined;
  const record = claims as Record<string, unknown>;
  if (typeof record.email === "string") return record.email;
  if (typeof record.primary_email_address === "string") {
    return record.primary_email_address;
  }
  return undefined;
}

async function verifyJwt(token: string, secretKey: string) {
  try {
    const payload = await verifyToken(token, { secretKey });
    const uid = typeof payload.sub === "string" ? payload.sub.trim() : "";
    if (!uid) return null;
    return {
      uid,
      email: emailFromClaims(payload),
      factorVerificationAge: readFactorVerificationAge({ sessionClaims: payload }),
    };
  } catch {
    return null;
  }
}

async function cookieSession(secretKey: string) {
  try {
    const store = await cookies();
    const session =
      store.get("__session")?.value ||
      store.getAll().find((cookie) => cookie.name.startsWith("__session"))
        ?.value;
    if (!session) return null;
    return verifyJwt(session, secretKey);
  } catch {
    return null;
  }
}

/**
 * Resolve identity and MFA assurance from one credential.
 * A Bearer token, when present, is the identity source. Cookie-session
 * assurance is never applied to a different Bearer identity. Conflicting
 * cookie and Bearer users are rejected.
 */
export async function resolveRequestIdentity(
  request?: Request | null
): Promise<RequestIdentity | null> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const authHeader = request?.headers.get("Authorization") ?? null;
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : "";

  if (bearerToken) {
    if (!secretKey) return null;
    const fromBearer = await verifyJwt(bearerToken, secretKey);
    if (!fromBearer) return null;
    const fromCookie = secretKey ? await cookieSession(secretKey) : null;
    if (fromCookie && fromCookie.uid !== fromBearer.uid) {
      throw new AuthContextConflictError();
    }
    return {
      uid: fromBearer.uid,
      email: fromBearer.email,
      source: "bearer",
      factorVerificationAge: fromBearer.factorVerificationAge,
    };
  }

  if (secretKey) {
    const fromCookie = await cookieSession(secretKey);
    if (fromCookie) {
      return {
        uid: fromCookie.uid,
        email: fromCookie.email,
        source: "cookie",
        factorVerificationAge: fromCookie.factorVerificationAge,
      };
    }
  }

  try {
    const session = await auth();
    const userId = session.userId?.trim() ?? "";
    if (!userId) return null;
    return {
      uid: userId,
      email: emailFromClaims(session.sessionClaims),
      source: "session",
      factorVerificationAge: readFactorVerificationAge({
        factorVerificationAge:
          "factorVerificationAge" in session
            ? (session as { factorVerificationAge?: unknown }).factorVerificationAge
            : undefined,
        sessionClaims: session.sessionClaims,
      }),
    };
  } catch {
    return null;
  }
}
