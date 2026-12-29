"use server";

import { desc, eq, and } from "drizzle-orm";
import { auth } from "@clerk/nextjs/server";

import { db } from "@/db";
import { donations } from "@/db/schema";
import {
  getDonationById as loadDonationById,
  getDonationCampaignById as loadCampaignById,
  listDonationCampaigns,
} from "@/lib/postgres/features";
import { mapDonation } from "@/lib/postgres/mappers";
import {
  toPublicDonation,
  toPublicDonationCampaign,
} from "@/lib/donations/public-campaign-dto";
import { loadDonationCampaignForAdmin } from "@/lib/donations/admin-campaign";
import {
  loadChurchDonationsForAdmin,
  loadDonationsForAuthenticatedDonor,
} from "@/lib/donations/donation-access";
import type { ContentQueryInput } from "@/lib/content/content-scope";
import { PUBLIC_PLATFORM_CONTENT_QUERY } from "@/lib/content/content-scope";
import { contentScopeWhere, resolveContentQuery } from "@/lib/content/content-scope";
import type {
  FirebaseDonation,
  FirebaseDonationCampaign,
} from "@/types/firebase-donation";

async function requireSignedInUser(message: string): Promise<string> {
  try {
    const { userId } = await auth();
    if (userId) return userId;
  } catch {
    // Missing Clerk request context is treated as signed out.
  }
  throw new Error(message);
}

export async function getDonationCampaigns(
  scope: ContentQueryInput
): Promise<FirebaseDonationCampaign[]> {
  const campaigns = await listDonationCampaigns(scope);
  return campaigns.map(toPublicDonationCampaign);
}

export async function getActiveDonationCampaigns(
  scope: ContentQueryInput,
  options?: { limit?: number; offset?: number }
): Promise<FirebaseDonationCampaign[]> {
  const campaigns = await listDonationCampaigns(scope, {
    publishedOnly: true,
    limit: options?.limit,
    offset: options?.offset,
  });
  return campaigns.map(toPublicDonationCampaign);
}

export async function getDonationCampaignById(
  campaignId: string
): Promise<FirebaseDonationCampaign | null> {
  const campaign = await loadCampaignById(campaignId);
  return campaign ? toPublicDonationCampaign(campaign) : null;
}

export async function getDonationCampaignByIdForAdmin(
  campaignId: string
): Promise<FirebaseDonationCampaign | null> {
  const userId = await requireSignedInUser("Sign in to manage donations.");
  return loadDonationCampaignForAdmin(userId, campaignId);
}

export async function getRecentDonations(
  limit = 10
): Promise<FirebaseDonation[]> {
  const rows = await db
    .select()
    .from(donations)
    .where(
      contentScopeWhere(
        {
          contentScope: donations.contentScope,
          organizationId: donations.organizationId,
          churchId: donations.churchId,
        },
        resolveContentQuery(PUBLIC_PLATFORM_CONTENT_QUERY)
      )
    )
    .orderBy(desc(donations.createdAt))
    .limit(limit);
  return rows.map((row) => toPublicDonation(mapDonation(row)));
}

export async function getCompletedDonationStats(): Promise<{
  totalDonations: number;
  amountRaised: number;
}> {
  const rows = await db
    .select()
    .from(donations)
    .where(
      and(
        eq(donations.paymentStatus, "completed"),
        contentScopeWhere(
          {
            contentScope: donations.contentScope,
            organizationId: donations.organizationId,
            churchId: donations.churchId,
          },
          resolveContentQuery(PUBLIC_PLATFORM_CONTENT_QUERY)
        )
      )
    );
  return {
    totalDonations: rows.length,
    amountRaised: rows.reduce((sum, row) => sum + Number(row.amount ?? 0), 0),
  };
}

export async function getDonationById(
  donationId: string
): Promise<FirebaseDonation | null> {
  const donation = await loadDonationById(donationId);
  return donation ? toPublicDonation(donation) : null;
}

export async function getChurchDonations(
  scope: ContentQueryInput
): Promise<FirebaseDonation[]> {
  const userId = await requireSignedInUser("Sign in to manage donations.");
  return loadChurchDonationsForAdmin(userId, scope);
}

export async function getDonationsByEmail(
  _email?: string
): Promise<FirebaseDonation[]> {
  const userId = await requireSignedInUser("Sign in to view your donations.");
  return loadDonationsForAuthenticatedDonor(userId);
}
