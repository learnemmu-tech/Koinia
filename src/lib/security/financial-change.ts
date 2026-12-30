import "server-only";

import { createHash } from "node:crypto";
import { and, eq, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  churchDonationMethods,
  churchMemberships,
  churches,
  financialChangeRequests,
  organizationMemberships,
  users,
} from "@/db/schema";
import {
  cleanupUncommittedDonationQr,
  removeChurchQr,
  saveChurchQrImage,
  saveChurchReceivingMethod,
} from "@/lib/donations/church-receiving";
import {
  accountLast4,
  decryptDonationField,
  encryptDonationField,
  type ChurchReceivingMethod,
} from "@/lib/donations/receiving-validation";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { userCanReviewChurchMemberships } from "@/lib/postgres/session";
import { maskUpiId } from "@/lib/security/mask";
import { hashSecuritySnapshot, recordSecurityEvent } from "@/lib/security/record-event";
import { requireServerStepUp } from "@/lib/security/step-up";

export const FINANCIAL_CHANGE_TTL_MS = 24 * 60 * 60 * 1000;

export type FinancialChangeType =
  | "bank_transfer"
  | "upi_id"
  | "upi_qr"
  | "qr_remove"
  | "offline";

type ReceivingMethodPayload = {
  kind: "receiving_method";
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
};

type QrPayload = {
  kind: "upi_qr";
  churchId: string;
  fileName: string;
  mimeType: string;
  bytesBase64: string;
  confirmDetails: boolean;
  confirmMismatch: boolean;
};

type QrRemovePayload = {
  kind: "qr_remove";
  churchId: string;
};

type FinancialPayload = ReceivingMethodPayload | QrPayload | QrRemovePayload;

type FinancialExecutor = typeof db;

export type PendingFinancialChange = {
  id: string;
  churchId: string;
  changeType: string;
  confirmationSummary: string;
  requestedByUserId: string;
  expiresAt: string;
  createdAt: string;
};

function payloadHash(payload: FinancialPayload): string {
  if (payload.kind === "receiving_method") {
    return hashSecuritySnapshot({
      kind: payload.kind,
      method: payload.method,
      enabled: payload.enabled,
      last4: payload.accountNumber ? accountLast4(payload.accountNumber) : null,
      upiMasked: payload.upiId ? maskUpiId(payload.upiId) : null,
      ifscCode: payload.ifscCode ?? null,
    });
  }
  if (payload.kind === "upi_qr") {
    return createHash("sha256")
      .update(Buffer.from(payload.bytesBase64, "base64"))
      .digest("hex");
  }
  return hashSecuritySnapshot({ kind: payload.kind, churchId: payload.churchId });
}

function confirmationFor(payload: FinancialPayload): string {
  if (payload.kind === "qr_remove") {
    return "Remove the church donation QR. Donor payments will stop using the current QR after approval.";
  }
  if (payload.kind === "upi_qr") {
    return "Replace the church donation QR. The current QR stays in place until a second administrator approves.";
  }
  if (payload.method === "bank_transfer") {
    const last4 = payload.accountNumber ? accountLast4(payload.accountNumber) : "existing";
    return `Change bank receiving details ending ${last4}. Current donor details stay unchanged until approval.`;
  }
  if (payload.method === "upi_id") {
    return `Change the church UPI ID to ${payload.upiId ? maskUpiId(payload.upiId) : "a new value"}. Current donor details stay unchanged until approval.`;
  }
  if (payload.method === "offline") {
    return payload.enabled
      ? "Enable offline donation recording. Current donor details stay unchanged until approval."
      : "Disable offline donation recording. Current donor details stay unchanged until approval.";
  }
  return "Change church receiving settings. Current donor details stay unchanged until approval.";
}

async function requireChurchManager(clerkId: string, churchId: string) {
  const user = await getAppUserByClerkId(clerkId);
  const allowed = user
    ? await userCanReviewChurchMemberships(clerkId, user.email, churchId)
    : false;
  if (!user || !allowed) {
    throw new Error("You do not have access to this church.");
  }
  const [church] = await db
    .select({ id: churches.id, organizationId: churches.organizationId })
    .from(churches)
    .where(eq(churches.id, churchId))
    .limit(1);
  if (!church) throw new Error("You do not have access to this church.");
  return { user, church };
}

type FinancialReader = Pick<typeof db, "select" | "execute">;

async function lockChurchReceivingChanges(
  executor: Pick<typeof db, "execute">,
  churchId: string
) {
  const result = await executor.execute(
    sql`select id from churches where id = ${churchId} for update`
  );
  const rows = Array.isArray(result)
    ? result
    : ((result as { rows?: unknown[] }).rows ?? []);
  if (rows.length === 0) {
    throw new Error("You do not have access to this church.");
  }
}

async function eligibleApproverIds(
  churchId: string,
  organizationId: string,
  executor: FinancialReader = db
) {
  const churchAdmins = await executor
    .select({ userId: churchMemberships.userId })
    .from(churchMemberships)
    .where(
      and(
        eq(churchMemberships.churchId, churchId),
        eq(churchMemberships.status, "active"),
        eq(churchMemberships.role, "church_admin")
      )
    );
  const orgAdmins = await executor
    .select({
      userId: organizationMemberships.userId,
      role: organizationMemberships.role,
    })
    .from(organizationMemberships)
    .where(
      and(
        eq(organizationMemberships.organizationId, organizationId),
        eq(organizationMemberships.status, "active")
      )
    );
  const ids = new Set<string>();
  for (const row of churchAdmins) ids.add(row.userId);
  for (const row of orgAdmins) {
    if (row.role === "owner" || row.role === "org_admin") ids.add(row.userId);
  }
  return ids;
}

async function executePayload(
  clerkId: string,
  payload: FinancialPayload,
  executor?: FinancialExecutor
) {
  if (payload.kind === "receiving_method") {
    return saveChurchReceivingMethod({ ...payload, clerkId, executor });
  }
  if (payload.kind === "upi_qr") {
    return saveChurchQrImage({
      clerkId,
      churchId: payload.churchId,
      fileName: payload.fileName,
      mimeType: payload.mimeType,
      bytes: Buffer.from(payload.bytesBase64, "base64"),
      confirmDetails: payload.confirmDetails,
      confirmMismatch: payload.confirmMismatch,
      executor,
    });
  }
  await removeChurchQr(clerkId, payload.churchId, executor);
  return { authorizationRevoked: true };
}

export async function expireAbandonedFinancialChanges(now = new Date()) {
  const expired = await db
    .update(financialChangeRequests)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        eq(financialChangeRequests.status, "pending"),
        lte(financialChangeRequests.expiresAt, now)
      )
    )
    .returning({
      id: financialChangeRequests.id,
      churchId: financialChangeRequests.churchId,
      organizationId: financialChangeRequests.organizationId,
    });
  for (const row of expired) {
    await recordSecurityEvent(db, {
      eventType: "donation.receiving.change_expired",
      category: "receiving_details",
      severity: "important",
      outcome: "failed",
      actor: { source: "system", systemActor: "system.cron" },
      organizationId: row.organizationId,
      churchId: row.churchId,
      entityType: "financial_change_request",
      entityId: row.id,
      metadata: { status: "expired" },
    });
  }
  return expired.length;
}

export async function listPendingFinancialChanges(
  clerkId: string,
  churchId: string
): Promise<PendingFinancialChange[]> {
  await requireChurchManager(clerkId, churchId);
  await expireAbandonedFinancialChanges();
  const rows = await db
    .select({
      id: financialChangeRequests.id,
      churchId: financialChangeRequests.churchId,
      changeType: financialChangeRequests.changeType,
      confirmationSummary: financialChangeRequests.confirmationSummary,
      requestedByUserId: financialChangeRequests.requestedByUserId,
      expiresAt: financialChangeRequests.expiresAt,
      createdAt: financialChangeRequests.createdAt,
    })
    .from(financialChangeRequests)
    .where(
      and(
        eq(financialChangeRequests.churchId, churchId),
        eq(financialChangeRequests.status, "pending")
      )
    );
  return rows.map((row) => ({
    ...row,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }));
}

async function createOrExecute(input: {
  clerkId: string;
  churchId: string;
  changeType: FinancialChangeType;
  payload: FinancialPayload;
}) {
  const { user, church } = await requireChurchManager(input.clerkId, input.churchId);
  await requireServerStepUp({
    clerkId: input.clerkId,
    operation: "receiving_method_change",
    organizationId: church.organizationId,
    churchId: church.id,
  });
  await expireAbandonedFinancialChanges();
  const confirmation = confirmationFor(input.payload);
  const hash = payloadHash(input.payload);
  const now = new Date();
  let uploadedQrKey: string | null = null;

  try {
    const outcome = await db.transaction(async (tx) => {
      await lockChurchReceivingChanges(tx, church.id);
      const approvers = await eligibleApproverIds(
        church.id,
        church.organizationId,
        tx
      );
      approvers.delete(user.id);

      if (approvers.size === 0) {
        const [exceptionRow] = await tx
          .insert(financialChangeRequests)
          .values({
            organizationId: church.organizationId,
            churchId: church.id,
            changeType: input.changeType,
            status: "approved",
            requestedByUserId: user.id,
            decidedByUserId: user.id,
            payloadCiphertext: encryptDonationField(JSON.stringify(input.payload)),
            payloadHash: hash,
            confirmationSummary: confirmation,
            singleAdminException: true,
            expiresAt: new Date(now.getTime() + FINANCIAL_CHANGE_TTL_MS),
            decidedAt: now,
          })
          .returning({ id: financialChangeRequests.id });
        if (!exceptionRow) throw new Error("Could not store the approval request.");

        const executed = await executePayload(
          input.clerkId,
          input.payload,
          tx as unknown as FinancialExecutor
        );
        if (
          input.payload.kind === "upi_qr" &&
          executed &&
          typeof executed === "object" &&
          "objectKey" in executed &&
          typeof executed.objectKey === "string"
        ) {
          uploadedQrKey = executed.objectKey;
        }

        await tx
          .update(financialChangeRequests)
          .set({
            status: "executed",
            executedAt: now,
            payloadCiphertext: "executed",
          })
          .where(eq(financialChangeRequests.id, exceptionRow.id));

        await recordSecurityEvent(tx, {
          eventType: "donation.receiving.single_admin_exception",
          category: "receiving_details",
          severity: "high",
          outcome: "success",
          actor: { source: "authenticated", clerkId: input.clerkId },
          organizationId: church.organizationId,
          churchId: church.id,
          entityType: "financial_change_request",
          entityId: exceptionRow.id,
          metadata: {
            changeType: input.changeType,
            confirmation,
            reason: "no_second_administrator",
            singleAdminException: true,
          },
          afterHash: hash,
        });
        return { pendingApproval: false as const, confirmation, ...executed };
      }

      const [pending] = await tx
        .select({ id: financialChangeRequests.id })
        .from(financialChangeRequests)
        .where(
          and(
            eq(financialChangeRequests.churchId, church.id),
            eq(financialChangeRequests.status, "pending")
          )
        )
        .limit(1);
      if (pending) {
        throw new Error(
          "A receiving-method change is already waiting for approval. Current donor details remain unchanged."
        );
      }

      const [created] = await tx
        .insert(financialChangeRequests)
        .values({
          organizationId: church.organizationId,
          churchId: church.id,
          changeType: input.changeType,
          status: "pending",
          requestedByUserId: user.id,
          payloadCiphertext: encryptDonationField(JSON.stringify(input.payload)),
          payloadHash: hash,
          confirmationSummary: confirmation,
          expiresAt: new Date(Date.now() + FINANCIAL_CHANGE_TTL_MS),
        })
        .returning({ id: financialChangeRequests.id });

      if (!created) throw new Error("Could not store the approval request.");

      await recordSecurityEvent(tx, {
        eventType: "donation.receiving.change_requested",
        category: "receiving_details",
        severity: "important",
        outcome: "success",
        actor: { source: "authenticated", clerkId: input.clerkId },
        organizationId: church.organizationId,
        churchId: church.id,
        entityType: "financial_change_request",
        entityId: created.id,
        metadata: { changeType: input.changeType, confirmation },
        afterHash: hash,
      });

      return {
        pendingApproval: true as const,
        requestId: created.id,
        confirmation,
        authorizationRevoked: false,
      };
    });
    return outcome;
  } catch (error) {
    if (uploadedQrKey) await cleanupUncommittedDonationQr(uploadedQrKey);
    throw error;
  }
}

export async function submitReceivingMethodChange(input: {
  clerkId: string;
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
}) {
  return createOrExecute({
    clerkId: input.clerkId,
    churchId: input.churchId,
    changeType: input.method,
    payload: { kind: "receiving_method", ...input },
  });
}

export async function submitQrChange(input: {
  clerkId: string;
  churchId: string;
  fileName: string;
  mimeType: string;
  bytes: Buffer;
  confirmDetails: boolean;
  confirmMismatch: boolean;
}) {
  return createOrExecute({
    clerkId: input.clerkId,
    churchId: input.churchId,
    changeType: "upi_qr",
    payload: {
      kind: "upi_qr",
      churchId: input.churchId,
      fileName: input.fileName,
      mimeType: input.mimeType,
      bytesBase64: input.bytes.toString("base64"),
      confirmDetails: input.confirmDetails,
      confirmMismatch: input.confirmMismatch,
    },
  });
}

export async function submitQrRemoval(clerkId: string, churchId: string) {
  return createOrExecute({
    clerkId,
    churchId,
    changeType: "qr_remove",
    payload: { kind: "qr_remove", churchId },
  });
}

export async function decideFinancialChange(input: {
  clerkId: string;
  requestId: string;
  decision: "approve" | "reject";
}) {
  await expireAbandonedFinancialChanges();
  const [existing] = await db
    .select()
    .from(financialChangeRequests)
    .where(eq(financialChangeRequests.id, input.requestId))
    .limit(1);
  if (!existing) throw new Error("Approval request not found.");
  const { user, church } = await requireChurchManager(input.clerkId, existing.churchId);
  if (church.organizationId !== existing.organizationId) {
    throw new Error("You do not have access to this church.");
  }
  await requireServerStepUp({
    clerkId: input.clerkId,
    operation: "financial_change_decision",
    organizationId: existing.organizationId,
    churchId: existing.churchId,
  });
  if (existing.status !== "pending") {
    throw new Error("This approval request is no longer pending.");
  }
  if (existing.expiresAt.getTime() <= Date.now()) {
    throw new Error("This approval request has expired. Current donor details remain unchanged.");
  }
  if (existing.requestedByUserId === user.id) {
    await recordSecurityEvent(db, {
      eventType: "donation.receiving.change_self_approval_denied",
      category: "authorization",
      severity: "high",
      outcome: "denied",
      actor: { source: "authenticated", clerkId: input.clerkId },
      organizationId: existing.organizationId,
      churchId: existing.churchId,
      entityType: "financial_change_request",
      entityId: existing.id,
      metadata: { reason: "self_approval" },
    });
    throw new Error("The administrator who requested this change cannot approve it.");
  }

  if (input.decision === "reject") {
    const [updated] = await db
      .update(financialChangeRequests)
      .set({
        status: "rejected",
        decidedByUserId: user.id,
        decidedAt: new Date(),
        payloadCiphertext: "rejected",
      })
      .where(
        and(
          eq(financialChangeRequests.id, existing.id),
          eq(financialChangeRequests.status, "pending")
        )
      )
      .returning({ id: financialChangeRequests.id });
    if (!updated) throw new Error("This approval request is no longer pending.");
    await recordSecurityEvent(db, {
      eventType: "donation.receiving.change_rejected",
      category: "receiving_details",
      severity: "important",
      outcome: "success",
      actor: { source: "authenticated", clerkId: input.clerkId },
      organizationId: existing.organizationId,
      churchId: existing.churchId,
      entityType: "financial_change_request",
      entityId: existing.id,
      metadata: { changeType: existing.changeType },
    });
    return { executed: false as const };
  }

  let uploadedQrKey: string | null = null;
  try {
    return await db.transaction(async (tx) => {
    await lockChurchReceivingChanges(tx, existing.churchId);
    await tx.execute(
      sql`select id from financial_change_requests where id = ${existing.id} for update`
    );
    const [row] = await tx
      .select()
      .from(financialChangeRequests)
      .where(eq(financialChangeRequests.id, existing.id))
      .limit(1);
    if (!row) throw new Error("Approval request not found.");
    if (row.status !== "pending") {
      throw new Error("This approval request is no longer pending.");
    }
    if (row.expiresAt.getTime() <= Date.now()) {
      throw new Error("This approval request has expired. Current donor details remain unchanged.");
    }
    if (row.requestedByUserId === user.id) {
      throw new Error("The administrator who requested this change cannot approve it.");
    }

    const stillAllowed = await userCanReviewChurchMemberships(
      input.clerkId,
      user.email,
      row.churchId
    );
    if (!stillAllowed) {
      throw new Error("You do not have access to this church.");
    }

    const [claimed] = await tx
      .update(financialChangeRequests)
      .set({
        status: "approved",
        decidedByUserId: user.id,
        decidedAt: new Date(),
      })
      .where(
        and(
          eq(financialChangeRequests.id, row.id),
          eq(financialChangeRequests.status, "pending")
        )
      )
      .returning();
    if (!claimed) throw new Error("This approval request is no longer pending.");

    await recordSecurityEvent(tx, {
      eventType: "donation.receiving.change_approved",
      category: "receiving_details",
      severity: "important",
      outcome: "success",
      actor: { source: "authenticated", clerkId: input.clerkId },
      organizationId: row.organizationId,
      churchId: row.churchId,
      entityType: "financial_change_request",
      entityId: row.id,
      metadata: { changeType: row.changeType },
    });

    const payload = JSON.parse(decryptDonationField(claimed.payloadCiphertext)) as FinancialPayload;
    const [requester] = await tx
      .select({ clerkId: users.clerkId })
      .from(users)
      .where(eq(users.id, claimed.requestedByUserId))
      .limit(1);
    const executorClerkId = requester?.clerkId;
    const requesterStillAllowed = executorClerkId
      ? await userCanReviewChurchMemberships(
          executorClerkId,
          undefined,
          claimed.churchId
        )
      : false;
    if (!executorClerkId || !requesterStillAllowed) {
      throw new Error("The requesting administrator is no longer authorized.");
    }

    const before = await tx
      .select({
        method: churchDonationMethods.method,
        last4: churchDonationMethods.accountNumberLast4,
        enabled: churchDonationMethods.enabled,
      })
      .from(churchDonationMethods)
      .where(eq(churchDonationMethods.churchId, claimed.churchId));

    const result = await executePayload(
      input.clerkId,
      payload,
      tx as unknown as FinancialExecutor
    );
    if (
      payload.kind === "upi_qr" &&
      result &&
      typeof result === "object" &&
      "objectKey" in result &&
      typeof result.objectKey === "string"
    ) {
      uploadedQrKey = result.objectKey;
    }

    const [executed] = await tx
      .update(financialChangeRequests)
      .set({
        status: "executed",
        executedAt: new Date(),
        payloadCiphertext: "executed",
      })
      .where(
        and(
          eq(financialChangeRequests.id, claimed.id),
          eq(financialChangeRequests.status, "approved")
        )
      )
      .returning({ id: financialChangeRequests.id });
    if (!executed) {
      throw new Error("This change was already executed.");
    }

    await recordSecurityEvent(tx, {
      eventType: "donation.receiving.change_executed",
      category: "receiving_details",
      severity: "high",
      outcome: "success",
      actor: { source: "authenticated", clerkId: input.clerkId },
      organizationId: claimed.organizationId,
      churchId: claimed.churchId,
      entityType: "financial_change_request",
      entityId: claimed.id,
      metadata: { changeType: claimed.changeType },
      beforeHash: hashSecuritySnapshot({ methods: before }),
      afterHash: claimed.payloadHash,
    });

    return { executed: true as const, ...result };
    });
  } catch (error) {
    if (uploadedQrKey) await cleanupUncommittedDonationQr(uploadedQrKey);
    throw error;
  }
}

export async function receivingDetailsUnchangedWhilePending(churchId: string) {
  const [pending] = await db
    .select({ id: financialChangeRequests.id })
    .from(financialChangeRequests)
    .where(
      and(
        eq(financialChangeRequests.churchId, churchId),
        eq(financialChangeRequests.status, "pending")
      )
    )
    .limit(1);
  return Boolean(pending);
}
