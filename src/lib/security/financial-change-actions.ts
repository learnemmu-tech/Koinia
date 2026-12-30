"use server";

import { auth, reverificationError } from "@clerk/nextjs/server";

import {
  decideFinancialChange,
  listPendingFinancialChanges,
} from "./financial-change";
import { requireServerStepUp, StepUpRequiredError } from "./step-up";
import { stepUpRequiresClerkPrompt } from "./step-up-policy";

async function clerkId() {
  const { userId } = await auth();
  if (!userId) throw new Error("Sign in to manage donations.");
  return userId;
}

async function enforceFinancialStepUp(churchId: string) {
  try {
    await requireServerStepUp({
      clerkId: await clerkId(),
      operation: "financial_change_decision",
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

export async function loadPendingFinancialChanges(churchId: string) {
  return listPendingFinancialChanges(await clerkId(), churchId);
}

export async function approveFinancialChange(requestId: string, churchId: string) {
  const prompt = await enforceFinancialStepUp(churchId);
  if (prompt) return prompt;
  return decideFinancialChange({
    clerkId: await clerkId(),
    requestId,
    decision: "approve",
  });
}

export async function rejectFinancialChange(requestId: string, churchId: string) {
  const prompt = await enforceFinancialStepUp(churchId);
  if (prompt) return prompt;
  return decideFinancialChange({
    clerkId: await clerkId(),
    requestId,
    decision: "reject",
  });
}
