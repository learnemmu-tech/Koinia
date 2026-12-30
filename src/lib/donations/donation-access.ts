import "server-only";

import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import {
  resolveContentQuery,
  type ContentQueryInput,
} from "@/lib/content/content-scope";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import {
  listDonations,
  listDonationsByEmail,
} from "@/lib/postgres/features";
import { userCanReviewChurchMemberships } from "@/lib/postgres/session";
import { getChurchRowById } from "@/lib/postgres/tenants";
import type { FirebaseDonation } from "@/types/firebase-donation";

export class DonationRecordAccessError extends Error {
  constructor(message = "You do not have access to these donations.") {
    super(message);
    this.name = "DonationRecordAccessError";
  }
}

/** Private donor history for the signed-in account. Email is taken from the user record. */
export async function loadDonationsForAuthenticatedDonor(
  clerkId: string
): Promise<FirebaseDonation[]> {
  const appUser = await getAppUserByClerkId(clerkId);
  const email = appUser?.email?.trim().toLowerCase() ?? "";
  if (!appUser || !email) throw new DonationRecordAccessError("Sign in to view your donations.");
  return listDonationsByEmail(email);
}

/** Full church donation records for an authorised church or platform administrator. */
export async function loadChurchDonationsForAdmin(
  clerkId: string,
  scope: ContentQueryInput
): Promise<FirebaseDonation[]> {
  const appUser = await getAppUserByClerkId(clerkId);
  if (!appUser) throw new DonationRecordAccessError();

  const query = resolveContentQuery(scope);
  if (query.kind === "empty") return [];

  if (query.kind === "platform_public") {
    if (!isPlatformSuperAdmin(appUser.platformRole)) {
      throw new DonationRecordAccessError();
    }
    return listDonations(scope);
  }

  const church = await getChurchRowById(query.churchId);
  if (!church || church.organizationId !== query.organizationId) {
    throw new DonationRecordAccessError();
  }

  const allowed = await userCanReviewChurchMemberships(
    clerkId,
    appUser.email,
    query.churchId
  );
  if (!allowed) {
    const { recordDonationSecurityEventBestEffort } = await import(
      "@/lib/security/donation-events"
    );
    await recordDonationSecurityEventBestEffort({
      eventType: "donation.cross_tenant_access_denied",
      category: "authorization",
      severity: "high",
      outcome: "denied",
      clerkId,
      organizationId: church.organizationId,
      churchId: church.id,
      metadata: { reason: "cross_tenant_or_unauthorized" },
    });
    throw new DonationRecordAccessError();
  }
  return listDonations({
    contentMode: "tenant",
    organizationId: church.organizationId,
    churchId: church.id,
  });
}
