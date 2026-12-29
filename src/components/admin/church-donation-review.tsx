"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  decideChurchDonation,
  loadChurchDonationReport,
  recordOfflineChurchDonation,
} from "@/lib/donations/church-receiving-actions";
import {
  offlineKeyAfterResult,
  offlineSubmissionKey,
} from "@/lib/donations/offline-submission";

type Report = Awaited<ReturnType<typeof loadChurchDonationReport>>;

export function ChurchDonationReview({ churchId }: { churchId: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [campaignId, setCampaignId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [donorName, setDonorName] = useState("");
  const offlineKey = useRef("");
  const [savingOffline, setSavingOffline] = useState(false);
  const [verifiedAmounts, setVerifiedAmounts] = useState<Record<string, string>>({});

  async function refresh() {
    const next = await loadChurchDonationReport({ churchId });
    setReport(next);
  }

  async function offline() {
    if (savingOffline) return;
    const key = offlineSubmissionKey(offlineKey.current, () => crypto.randomUUID());
    offlineKey.current = key;
    setSavingOffline(true);
    let succeeded = false;
    try {
      await recordOfflineChurchDonation({
        churchId,
        campaignId,
        amount: Number(amount),
        donatedOn: date,
        donorName,
        idempotencyKey: key,
      });
      succeeded = true;
      toast.success("Offline donation recorded. It is marked as admin-recorded, not an electronic payment.");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record the donation.");
    } finally {
      offlineKey.current = offlineKeyAfterResult(key, succeeded);
      setSavingOffline(false);
    }
  }

  async function decide(donationId: string, decision: "verified" | "rejected", submittedAmount: string) {
    const reason = decision === "rejected" ? window.prompt("Rejection reason") ?? "" : undefined;
    const verifiedAmount = Number(verifiedAmounts[donationId] ?? submittedAmount);
    if (decision === "verified") {
      if (!Number.isFinite(verifiedAmount) || verifiedAmount <= 0) {
        toast.error("Enter the actual amount received.");
        return;
      }
      if (!window.confirm(`Verify ₹${verifiedAmount} as the amount received? A screenshot or reference is not proof of settlement.`)) return;
    }
    try {
      await decideChurchDonation({
        churchId,
        donationId,
        decision,
        reason,
        verifiedAmount: decision === "verified" ? verifiedAmount : undefined,
      });
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the donation.");
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-border/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Verification and totals</h2>
        <Button type="button" variant="outline" onClick={() => void refresh()}>Refresh</Button>
      </div>
      {report ? (
        <p className="text-sm">
          Verified ₹{report.verifiedTotal} · Pending ₹{report.pendingTotal} · Rejected ₹{report.rejectedTotal}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Load totals to review pending church donations.</p>
      )}
      <div className="grid gap-2 md:grid-cols-4">
        <Input placeholder="Campaign id" value={campaignId} onChange={(event) => setCampaignId(event.target.value)} />
        <Input placeholder="Amount INR" value={amount} onChange={(event) => setAmount(event.target.value)} />
        <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="Donation date" />
        <Input placeholder="Donor name" value={donorName} onChange={(event) => setDonorName(event.target.value)} />
      </div>
      <Button type="button" disabled={savingOffline} onClick={() => void offline()}>
        {savingOffline ? "Recording…" : "Record offline donation"}
      </Button>
      <ul className="space-y-2">
        {report?.rows.map((row) => {
          const reference = row.paymentReference?.trim() ?? "";
          const intendedAmount = row.intendedAmount ?? row.amount;
          const amountsDiffer = Number(intendedAmount) !== Number(row.amount);
          return (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <span className="space-y-1">
                <span className="block">
                  ₹{row.amount} · {row.receivingMethod ?? row.recordSource} · {row.verificationStatus ?? row.paymentStatus}
                </span>
                {amountsDiffer ? (
                  <span className="block text-muted-foreground">
                    Intended ₹{intendedAmount} · Submitted ₹{row.amount}
                  </span>
                ) : null}
                {row.duplicateReference ? (
                  <span className="block text-amber-700">
                    Duplicate UTR / payment reference for this church. Do not verify until the bank record is checked.
                  </span>
                ) : null}
                {reference ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span>
                      UTR / reference: <span className="font-medium">{reference}</span>
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard.writeText(reference).then(
                          () => toast.success("UTR copied"),
                          () => toast.error("Could not copy UTR")
                        );
                      }}
                    >
                      Copy
                    </Button>
                  </span>
                ) : (
                  <span className="block text-muted-foreground">No UTR / reference</span>
                )}
              </span>
              {row.verificationStatus === "awaiting_verification" ? (
                <span className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Amount received
                    <Input
                      type="number"
                      min={1}
                      step="0.01"
                      className="h-9 w-28"
                      value={verifiedAmounts[row.id] ?? row.amount}
                      onChange={(event) =>
                        setVerifiedAmounts((current) => ({
                          ...current,
                          [row.id]: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <Button type="button" size="sm" onClick={() => void decide(row.id, "verified", row.amount)}>Verify</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => void decide(row.id, "rejected", row.amount)}>Reject</Button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
