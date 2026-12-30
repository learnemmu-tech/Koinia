"use server";

import { auth, reverificationError } from "@clerk/nextjs/server";

import {
  churchDonationReport,
  getChurchDonationSettings,
  inspectChurchQr,
  previewChurchQr,
  recordOfflineDonation,
  reviewChurchDonation,
  saveChurchDonationDeclaration,
  saveDonorAcknowledgement,
  setCampaignReceivingMethods,
} from "@/lib/donations/church-receiving";
import { lookupIfsc } from "@/lib/donations/ifsc-lookup";
import type { ChurchReceivingMethod } from "@/lib/donations/receiving-validation";
import {
  submitQrChange,
  submitQrRemoval,
  submitReceivingMethodChange,
} from "@/lib/security/financial-change";
import { requireServerStepUp, StepUpRequiredError } from "@/lib/security/step-up";
import { stepUpRequiresClerkPrompt } from "@/lib/security/step-up-policy";

async function clerkId() {
  const { userId } = await auth();
  if (!userId) throw new Error("Sign in to manage donations.");
  return userId;
}

async function enforceSensitiveStepUp(operation: string, churchId: string) {
  try {
    await requireServerStepUp({
      clerkId: await clerkId(),
      operation,
      churchId,
    });
    return null;
  } catch (error) {
    if (
      error instanceof StepUpRequiredError &&
      stepUpRequiresClerkPrompt(error.reason)
    ) {
      return reverificationError("strict");
    }
    throw error;
  }
}

export async function loadChurchDonationSettings(churchId: string) {
  return getChurchDonationSettings(await clerkId(), churchId);
}

export async function saveDonationAcknowledgement(churchId: string, message: string) {
  await saveDonorAcknowledgement({
    clerkId: await clerkId(),
    churchId,
    message,
  });
}

export async function acceptDonationDeclaration(churchId: string) {
  const prompt = await enforceSensitiveStepUp("receiving_authorization", churchId);
  if (prompt) return prompt;
  await saveChurchDonationDeclaration({
    clerkId: await clerkId(),
    churchId,
    accepted: true,
  });
}

export async function saveReceivingMethod(input: {
  churchId: string;
  method: ChurchReceivingMethod;
  enabled: boolean;
  displayName: string;
  instructions?: string;
  upiId?: string;
  accountHolderName?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  branchName?: string;
  mfaVerified?: unknown;
}) {
  void input.mfaVerified;
  const prompt = await enforceSensitiveStepUp("receiving_method_change", input.churchId);
  if (prompt) return prompt;
  return submitReceivingMethodChange({ ...input, clerkId: await clerkId() });
}

export async function uploadDonationQr(formData: FormData) {
  const churchId = String(formData.get("churchId") ?? "");
  const prompt = await enforceSensitiveStepUp("qr_change", churchId);
  if (prompt) return prompt;
  const file = formData.get("file");
  if (!(file instanceof File)) throw new Error("Choose a QR image.");
  const bytes = Buffer.from(await file.arrayBuffer());
  return submitQrChange({
    clerkId: await clerkId(),
    churchId,
    fileName: file.name,
    mimeType: file.type,
    bytes,
    confirmDetails: formData.get("confirmDetails") === "true",
    confirmMismatch: formData.get("confirmMismatch") === "true",
  });
}

export async function inspectDonationQr(formData: FormData) {
  const churchId = String(formData.get("churchId") ?? "");
  const file = formData.get("file");
  if (!(file instanceof File)) throw new Error("Choose a QR image.");
  const bytes = Buffer.from(await file.arrayBuffer());
  return inspectChurchQr({
    clerkId: await clerkId(),
    churchId,
    mimeType: file.type,
    bytes,
  });
}

export async function lookupDonationIfsc(code: string) {
  await clerkId();
  return lookupIfsc(code);
}

export async function loadDonationQrPreview(churchId: string) {
  return previewChurchQr(await clerkId(), churchId);
}

export async function removeDonationQr(churchId: string) {
  const prompt = await enforceSensitiveStepUp("qr_remove", churchId);
  if (prompt) return prompt;
  return submitQrRemoval(await clerkId(), churchId);
}

export async function recordOfflineChurchDonation(input: {
  churchId: string;
  campaignId: string;
  amount: number;
  donatedOn: string;
  donorName?: string;
  donorPhone?: string;
  notes?: string;
  idempotencyKey?: string;
}) {
  const prompt = await enforceSensitiveStepUp("donation_record_offline", input.churchId);
  if (prompt) return prompt;
  return recordOfflineDonation({ ...input, clerkId: await clerkId() });
}

export async function decideChurchDonation(input: {
  churchId: string;
  donationId: string;
  decision: "verified" | "rejected";
  reason?: string;
  verifiedAmount?: number;
}) {
  const prompt = await enforceSensitiveStepUp(
    input.decision === "verified" ? "donation_verify" : "donation_reject",
    input.churchId
  );
  if (prompt) return prompt;
  await reviewChurchDonation({ ...input, clerkId: await clerkId() });
}

export async function loadChurchDonationReport(input: {
  churchId: string;
  from?: string;
  to?: string;
}) {
  return churchDonationReport({ ...input, clerkId: await clerkId() });
}

export async function saveCampaignMethods(input: {
  churchId: string;
  campaignId: string;
  methods: ChurchReceivingMethod[];
}) {
  const prompt = await enforceSensitiveStepUp("campaign_methods", input.churchId);
  if (prompt) return prompt;
  await setCampaignReceivingMethods({ ...input, clerkId: await clerkId() });
}
