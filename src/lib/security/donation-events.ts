import "server-only";

import { headers } from "next/headers";

import { db } from "@/db";

import {
  hashSecuritySnapshot,
  recordSecurityEvent,
  recordSecurityEventBestEffort,
  type SecurityEventWriter,
} from "./record-event";
import {
  clientIpFromHeaders,
  clerkIdFromSession,
  correlationIdFromHeaders,
  createCorrelationId,
  securityContextFromRequest,
  userAgentFromHeaders,
  type SecurityRequestContext,
} from "./request-context";
import type {
  SecurityEventCategory,
  SecurityEventOutcome,
  SecurityEventSeverity,
} from "./event-types";

export const DONATION_SECURITY_EVENTS = {
  bankCreated: "donation.bank_details.created",
  bankUpdated: "donation.bank_details.updated",
  bankDeleted: "donation.bank_details.deleted",
  upiCreated: "donation.upi.created",
  upiUpdated: "donation.upi.updated",
  upiDeleted: "donation.upi.deleted",
  qrUploaded: "donation.qr.uploaded",
  qrReplaced: "donation.qr.replaced",
  qrDeleted: "donation.qr.deleted",
  authorizationRevoked: "donation.receiving.authorization_revoked",
  authorizationGranted: "donation.receiving.authorization_granted",
  declarationSubmitted: "donation.receiving.declaration_submitted",
  methodEnabled: "donation.payment_method.enabled",
  methodDisabled: "donation.payment_method.disabled",
  submitted: "donation.submitted",
  verified: "donation.verified",
  rejected: "donation.rejected",
  amountCorrected: "donation.amount_corrected",
  recordedOffline: "donation.recorded_offline",
  duplicateReference: "donation.duplicate_reference_detected",
  invalidReference: "donation.invalid_reference_detected",
  alreadyReviewed: "donation.already_reviewed_attempt",
  unauthorizedReceiving: "donation.receiving.unauthorized",
  unauthorizedVerification: "donation.verification.unauthorized",
  unauthorizedCampaign: "donation.campaign.unauthorized",
  invalidReceiving: "donation.receiving.invalid",
  campaignCreated: "donation.campaign.created",
  campaignUpdated: "donation.campaign.updated",
  campaignPublished: "donation.campaign.published",
  campaignUnpublished: "donation.campaign.unpublished",
  campaignClosed: "donation.campaign.closed",
  campaignDeleted: "donation.campaign.deleted",
  campaignMethodsChanged: "donation.campaign.methods_changed",
} as const;

export type DonationSecurityEventType =
  (typeof DONATION_SECURITY_EVENTS)[keyof typeof DONATION_SECURITY_EVENTS];

type DonationEventInput = {
  eventType: DonationSecurityEventType | string;
  category: SecurityEventCategory;
  severity: SecurityEventSeverity;
  outcome: SecurityEventOutcome;
  clerkId?: string | null;
  anonymous?: boolean;
  organizationId?: string | null;
  churchId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  request?: Request | null;
};

async function donationContext(
  request?: Request | null
): Promise<SecurityRequestContext> {
  if (request) return securityContextFromRequest(request);
  try {
    const headerStore = await headers();
    return {
      clerkId: await clerkIdFromSession(),
      correlationId: correlationIdFromHeaders(headerStore),
      ipAddress: clientIpFromHeaders(headerStore),
      userAgent: userAgentFromHeaders(headerStore),
      occurredAt: new Date(),
    };
  } catch {
    return {
      clerkId: await clerkIdFromSession(),
      correlationId: createCorrelationId(),
      ipAddress: null,
      userAgent: null,
      occurredAt: new Date(),
    };
  }
}

function actorFor(input: DonationEventInput) {
  if (input.anonymous) return { source: "anonymous" as const };
  if (input.clerkId?.trim()) {
    return { source: "authenticated" as const, clerkId: input.clerkId.trim() };
  }
  return { source: "session" as const };
}

export async function recordDonationSecurityEvent(
  executor: SecurityEventWriter,
  input: DonationEventInput
) {
  return recordSecurityEvent(executor, {
    eventType: input.eventType,
    category: input.category,
    severity: input.severity,
    outcome: input.outcome,
    actor: actorFor(input),
    organizationId: input.organizationId,
    churchId: input.churchId,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata ?? {},
    beforeHash: input.before ? hashSecuritySnapshot(input.before) : null,
    afterHash: input.after ? hashSecuritySnapshot(input.after) : null,
    context: await donationContext(input.request),
  });
}

export async function recordDonationSecurityEventBestEffort(
  input: DonationEventInput
) {
  return recordSecurityEventBestEffort(db, {
    eventType: input.eventType,
    category: input.category,
    severity: input.severity,
    outcome: input.outcome,
    actor: actorFor(input),
    organizationId: input.organizationId,
    churchId: input.churchId,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata ?? {},
    beforeHash: input.before ? hashSecuritySnapshot(input.before) : null,
    afterHash: input.after ? hashSecuritySnapshot(input.after) : null,
    context: await donationContext(input.request),
  });
}
