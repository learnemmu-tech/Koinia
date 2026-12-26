"use client";

import { useEffect, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  Check,
  Copy,
  Heart,
  Info,
  Landmark,
  Loader2,
  Lock,
  QrCode,
  Smartphone,
} from "lucide-react";
import { useForm, type Resolver } from "react-hook-form";
import { toast } from "sonner";

import { siteConfig } from "@/config/site";
import type {
  DonationCurrency,
  FirebaseDonationCampaign,
} from "@/types/firebase-donation";
import { SUGGESTED_DONATION_AMOUNTS_INR } from "@/types/firebase-donation";

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  donationCheckoutFormSchema,
  type DonationCheckoutFormValues,
} from "@/lib/donation-form-validation";
import { formatDonationAmount } from "@/lib/donation-firestore";
import {
  donationReferenceCopy,
  publicReceivingMethodLabel,
} from "@/lib/donations/reference-copy";
import { cn } from "@/lib/utils";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

type DonateFormProps = {
  campaign: FirebaseDonationCampaign;
};

type CheckoutResponse = {
  donationId: string;
  provider: "stripe" | "razorpay";
  checkoutUrl?: string;
  sessionId?: string;
  orderId?: string;
  publicKey?: string;
  amount: number;
  currency: string;
  campaignTitle: string;
  error?: string;
};

const fieldClassName =
  "h-12 rounded-xl border border-border/80 bg-background text-base text-foreground shadow-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/40 focus-visible:ring-ring";

const labelClassName = "text-sm font-medium text-foreground/80";

const DIRECT_PAY_TOOLTIP =
  "Your donation goes directly to the church's bank or UPI account. FaithSouls does not collect or hold donation funds. After transferring, submit your transaction reference if available. The church will verify the payment before adding it to the campaign total.";

type ChurchMethod = {
  method: "upi_qr" | "upi_id" | "bank_transfer";
  displayName: string;
  instructions: string;
  qrUrl?: string;
  upiId?: string;
  accountHolderName?: string | null;
  bankName?: string | null;
  accountNumber?: string;
  accountNumberMasked?: string;
  ifscCode?: string | null;
  branchName?: string;
};

function CopyValueButton({
  value,
  label,
}: {
  value: string;
  label: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copyValue() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        throw new Error("clipboard unavailable");
      }
      setCopied(true);
      toast.success(`${label} copied`);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        const field = document.createElement("textarea");
        field.value = value;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.left = "-9999px";
        document.body.appendChild(field);
        field.select();
        const copiedOk = document.execCommand("copy");
        document.body.removeChild(field);
        if (!copiedOk) throw new Error("copy failed");
        setCopied(true);
        toast.success(`${label} copied`);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        toast.error(`Could not copy ${label.toLowerCase()}`);
      }
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copyValue()}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground",
        "transition-colors hover:border-primary/40 hover:text-foreground",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      )}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
    >
      {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}

function DirectPayInfo() {
  const [open, setOpen] = useState(false);

  return (
    <Tooltip open={open} onOpenChange={setOpen} delayDuration={150}>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex size-7 items-center justify-center rounded-full text-muted-foreground",
            "transition-colors hover:bg-muted hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          )}
          aria-label="About paying the church directly"
          onClick={(event) => {
            event.preventDefault();
            setOpen((current) => !current);
          }}
        >
          <Info className="size-4" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        align="start"
        className="max-w-[18rem] px-3 py-2 text-left text-xs leading-relaxed sm:max-w-sm sm:text-sm"
      >
        {DIRECT_PAY_TOOLTIP}
      </TooltipContent>
    </Tooltip>
  );
}

function TransferAmountBanner({
  amount,
  currency,
}: {
  amount: number;
  currency: DonationCurrency;
}) {
  if (amount <= 0) {
    return (
      <p className="rounded-xl border border-dashed border-border/80 bg-muted/40 px-3.5 py-2.5 text-sm text-muted-foreground">
        Select or enter the amount you will transfer to the church.
      </p>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-[hsl(var(--primary-subtle))] px-3.5 py-2.5">
      <p className="text-sm text-foreground/80">Amount to transfer</p>
      <p className="text-base font-semibold tabular-nums text-foreground">
        {formatDonationAmount(amount, currency)}
      </p>
    </div>
  );
}

function DetailRow({
  label,
  value,
  copyLabel,
  emphasize = false,
}: {
  label: string;
  value: string;
  copyLabel?: string;
  emphasize?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <p
          className={cn(
            "mt-0.5 break-all text-sm text-foreground",
            emphasize ? "font-semibold tracking-wide" : "font-medium"
          )}
        >
          {value}
        </p>
      </div>
      {copyLabel ? <CopyValueButton value={value} label={copyLabel} /> : null}
    </div>
  );
}

export function DonateForm({ campaign }: DonateFormProps) {
  const [processing, setProcessing] = useState(false);
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [methods, setMethods] = useState<ChurchMethod[]>([]);
  const [methodId, setMethodId] = useState<ChurchMethod["method"] | "">("");
  const [paymentReference, setPaymentReference] = useState("");
  const [transferredAmount, setTransferredAmount] = useState("");
  const [transferredEdited, setTransferredEdited] = useState(false);
  const [submittedStatus, setSubmittedStatus] = useState<string | null>(null);
  const [donorAcknowledgement, setDonorAcknowledgement] = useState("");
  const [bankPaymentDetails, setBankPaymentDetails] = useState<ChurchMethod | null>(null);
  const paysChurchDirectly = Boolean(campaign.churchId) && campaign.currency === "INR";
  const selectedMethod = methods.find((method) => method.method === methodId) ?? null;
  const bankTransferDetails =
    selectedMethod?.method === "bank_transfer" ?
      { ...selectedMethod, ...bankPaymentDetails, method: "bank_transfer" as const }
    : null;
  const referenceCopy = donationReferenceCopy(methodId);

  useEffect(() => {
    if (!paysChurchDirectly) return;
    void fetch(`/api/donations/methods?campaignId=${encodeURIComponent(campaign.id)}`)
      .then((response) => response.json())
      .then((payload: unknown) => {
        const body = payload as { methods?: ChurchMethod[]; donorAcknowledgement?: string };
        const next = body.methods ?? [];
        setDonorAcknowledgement(body.donorAcknowledgement?.trim() ?? "");
        setMethods(next);
        setMethodId(next[0]?.method ?? "");
      })
      .catch(() => setMethods([]));
  }, [campaign.id, paysChurchDirectly]);

  useEffect(() => {
    if (!paysChurchDirectly || methodId !== "bank_transfer") {
      setBankPaymentDetails(null);
      return;
    }
    let cancelled = false;
    void fetch(`/api/donations/payment-details?campaignId=${encodeURIComponent(campaign.id)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: unknown) => {
        if (cancelled || !payload || typeof payload !== "object") return;
        const body = payload as ChurchMethod;
        if (!body.accountNumber) return;
        setBankPaymentDetails({
          method: "bank_transfer",
          displayName: "",
          instructions: body.instructions ?? "",
          accountHolderName: body.accountHolderName,
          bankName: body.bankName,
          accountNumber: body.accountNumber,
          ifscCode: body.ifscCode,
          branchName: body.branchName,
        });
      })
      .catch(() => {
        if (!cancelled) setBankPaymentDetails(null);
      });
    return () => {
      cancelled = true;
    };
  }, [campaign.id, methodId, paysChurchDirectly]);

  const suggestedAmounts = useMemo(() => {
    if (campaign.currency === "INR") {
      return [...SUGGESTED_DONATION_AMOUNTS_INR];
    }
    return [25, 50, 100, 250];
  }, [campaign.currency]);

  const currencyPrefix = campaign.currency === "INR" ? "₹" : "$";

  const form = useForm<DonationCheckoutFormValues>({
    resolver: zodResolver(
      donationCheckoutFormSchema
    ) as Resolver<DonationCheckoutFormValues>,
    defaultValues: {
      donorName: "",
      donorEmail: "",
      amount: 0,
      isAnonymous: false,
    },
  });

  const isAnonymous = form.watch("isAnonymous");
  const amountValue = form.watch("amount");
  const transferredAmountValue = Number(transferredAmount);
  const buttonAmount =
    transferredAmountValue > 0 ?
      transferredAmountValue
    : amountValue > 0 ? amountValue
    : (selectedAmount ?? suggestedAmounts[0] ?? 0);

  useEffect(() => {
    if (!paysChurchDirectly || transferredEdited) return;
    setTransferredAmount(amountValue > 0 ? String(amountValue) : "");
  }, [amountValue, paysChurchDirectly, transferredEdited]);

  async function loadRazorpayScript(): Promise<boolean> {
    if (window.Razorpay) return true;

    return new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  async function openRazorpayCheckout(data: CheckoutResponse) {
    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay || !data.publicKey || !data.orderId) {
      throw new Error("Unable to load Razorpay checkout.");
    }

    const values = form.getValues();

    await new Promise<void>((resolve, reject) => {
      const razorpay = new window.Razorpay!({
        key: data.publicKey,
        amount: Math.round(data.amount * 100),
        currency: data.currency,
        name: siteConfig.name,
        description: data.campaignTitle,
        order_id: data.orderId,
        prefill: {
          name: values.isAnonymous ? "Anonymous" : values.donorName,
          email: values.donorEmail,
        },
        handler: async (response: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyResponse = await fetch("/api/donations/verify-razorpay", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                donationId: data.donationId,
                campaignId: campaign.id,
                orderId: response.razorpay_order_id,
                paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature,
              }),
            });

            if (!verifyResponse.ok) {
              const payload = (await verifyResponse.json()) as { error?: string };
              throw new Error(payload.error ?? "Payment verification failed.");
            }

            window.location.href = `/donations/success?donationId=${encodeURIComponent(data.donationId)}`;
            resolve();
          } catch (error) {
            reject(error);
          }
        },
        modal: {
          ondismiss: () => reject(new Error("Payment cancelled.")),
        },
      });

      razorpay.open();
    });
  }

  async function onSubmit(values: DonationCheckoutFormValues) {
    setProcessing(true);

    try {
      if (paysChurchDirectly) {
        if (!methodId) {
          throw new Error("This church has not enabled a donation method yet.");
        }
        const actualAmount = Number(transferredAmount);
        if (!Number.isFinite(actualAmount) || actualAmount <= 0) {
          throw new Error("Enter the amount you actually transferred.");
        }
        const idempotencyKey =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random()}`;
        const response = await fetch("/api/donations/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            campaignId: campaign.id,
            method: methodId,
            donorName: values.donorName,
            donorEmail: values.donorEmail,
            amount: actualAmount,
            intendedAmount: values.amount,
            isAnonymous: values.isAnonymous,
            paymentReference,
            idempotencyKey,
          }),
        });
        const data = (await response.json()) as { error?: string; message?: string };
        if (!response.ok) throw new Error(data.error ?? "Could not submit the donation.");
        setSubmittedStatus("awaiting_verification");
        toast.success(data.message ?? "Submitted for church verification.");
        return;
      }

      const idempotencyKey =
        typeof crypto !== "undefined" && "randomUUID" in crypto ?
          crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;

      const response = await fetch("/api/donations/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId: campaign.id,
          donorName: values.donorName,
          donorEmail: values.donorEmail,
          amount: values.amount,
          isAnonymous: values.isAnonymous,
          idempotencyKey,
        }),
      });

      const data = (await response.json()) as CheckoutResponse;

      if (!response.ok) {
        throw new Error(data.error ?? "Unable to start donation checkout.");
      }

      if (data.provider === "stripe" && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      if (data.provider === "razorpay") {
        await openRazorpayCheckout(data);
        return;
      }

      throw new Error("Unsupported payment provider.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to process donation."
      );
    } finally {
      setProcessing(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <div className="space-y-3">
          <div>
            <FormLabel className={labelClassName}>Donation amount</FormLabel>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Choose a suggested amount or enter your own. Transfer this amount to the church.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {suggestedAmounts.map((amount) => {
              const isSelected = amountValue === amount;
              return (
                <button
                  key={amount}
                  type="button"
                  disabled={processing}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedAmount(amount);
                    form.setValue("amount", amount, { shouldValidate: true });
                  }}
                  className={cn(
                    "flex h-12 items-center justify-center rounded-xl border text-sm font-semibold transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected ?
                      "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border/80 bg-background text-foreground hover:border-primary/40 hover:bg-[hsl(var(--primary-subtle))]",
                    "disabled:cursor-not-allowed disabled:opacity-60"
                  )}
                >
                  {formatDonationAmount(amount, campaign.currency)}
                </button>
              );
            })}
          </div>
        </div>

        <FormField
          control={form.control}
          name="amount"
          render={({ field }) => (
            <FormItem>
              <FormLabel className={labelClassName}>
                Or enter custom amount
              </FormLabel>
              <FormControl>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base text-muted-foreground">
                    {currencyPrefix}
                  </span>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    placeholder="Enter amount"
                    disabled={processing}
                    className={cn(fieldClassName, "pl-8")}
                    value={field.value || ""}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      field.onChange(next);
                      setSelectedAmount(null);
                    }}
                  />
                </div>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {paysChurchDirectly ? (
          <TransferAmountBanner amount={amountValue} currency={campaign.currency} />
        ) : null}

        {paysChurchDirectly ? (
          <div className="space-y-4 border-t border-border/60 pt-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Pay the church directly</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Transfer to the church, then submit your payment reference.
                </p>
              </div>
              <DirectPayInfo />
            </div>
            {methods.length === 0 ? (
              <p className="text-sm text-muted-foreground">No receiving method is enabled for this campaign.</p>
            ) : (
              <fieldset className="space-y-2.5">
                <legend className="sr-only">Payment method</legend>
                {methods.map((method) => {
                  const selected = methodId === method.method;
                  const Icon =
                    method.method === "upi_qr" ? QrCode
                    : method.method === "bank_transfer" ? Landmark
                    : Smartphone;
                  return (
                    <label
                      key={method.method}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors",
                        "hover:border-primary/40 hover:bg-muted/30",
                        "focus-within:ring-2 focus-within:ring-ring",
                        selected ?
                          "border-primary bg-[hsl(var(--primary-subtle))] shadow-sm"
                        : "border-border/70 bg-background"
                      )}
                    >
                      <input
                        type="radio"
                        name="receiving-method"
                        checked={selected}
                        onChange={() => {
                          setMethodId(method.method);
                          setPaymentReference("");
                        }}
                        className="size-4 shrink-0 accent-primary"
                      />
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-lg",
                          selected ? "bg-background text-primary" : "bg-muted text-primary"
                        )}
                      >
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
                        {publicReceivingMethodLabel(method.method)}
                      </span>
                      {selected ? (
                        <Check className="size-4 shrink-0 text-primary" aria-hidden />
                      ) : null}
                    </label>
                  );
                })}
              </fieldset>
            )}
            {selectedMethod?.method === "upi_qr" ? (
              <div className="space-y-4 rounded-2xl border border-border/70 bg-background p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">Pay with UPI QR Code</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Scan the church QR code and transfer the selected amount.
                    </p>
                  </div>
                </div>
                <TransferAmountBanner amount={amountValue} currency={campaign.currency} />
                {selectedMethod.qrUrl ? (
                  <div className="flex justify-center rounded-xl border border-border/60 bg-white p-4">
                    <img
                      src={selectedMethod.qrUrl}
                      alt="Church UPI QR code"
                      className="h-56 w-56 rounded-lg object-contain sm:h-64 sm:w-64"
                    />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">The church QR code is not available right now.</p>
                )}
                {selectedMethod.upiId ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        UPI ID
                      </p>
                      <p className="mt-0.5 break-all text-sm font-semibold text-foreground">
                        {selectedMethod.upiId}
                      </p>
                    </div>
                    <CopyValueButton value={selectedMethod.upiId} label="UPI ID" />
                  </div>
                ) : null}
                <ol className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--primary-subtle))] text-[11px] font-semibold text-primary">1</span>
                    <span>Open your UPI app and scan this church QR code.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--primary-subtle))] text-[11px] font-semibold text-primary">2</span>
                    <span>Transfer the selected donation amount to the church.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--primary-subtle))] text-[11px] font-semibold text-primary">3</span>
                    <span>Copy the UPI Transaction ID / UTR, then submit it below.</span>
                  </li>
                </ol>
                {selectedMethod.instructions ? (
                  <p className="text-sm leading-relaxed text-muted-foreground">{selectedMethod.instructions}</p>
                ) : null}
              </div>
            ) : null}
            {selectedMethod?.method === "upi_id" ? (
              <div className="space-y-4 rounded-2xl border border-border/70 bg-background p-4 sm:p-5">
                <div>
                  <p className="text-sm font-semibold text-foreground">Pay the church UPI ID</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Send the selected amount from your UPI app.
                  </p>
                </div>
                <TransferAmountBanner amount={amountValue} currency={campaign.currency} />
                {selectedMethod.upiId ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        UPI ID
                      </p>
                      <p className="mt-0.5 break-all text-sm font-semibold text-foreground">
                        {selectedMethod.upiId}
                      </p>
                    </div>
                    <CopyValueButton value={selectedMethod.upiId} label="UPI ID" />
                  </div>
                ) : null}
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Pay from your UPI app, then return here and submit the UPI Transaction ID / UTR.
                </p>
                {selectedMethod.instructions ? (
                  <p className="text-sm leading-relaxed text-muted-foreground">{selectedMethod.instructions}</p>
                ) : null}
              </div>
            ) : null}
            {bankTransferDetails ? (
              <div className="space-y-4 rounded-2xl border border-border/70 bg-background p-4 sm:p-5">
                <div>
                  <p className="text-sm font-semibold text-foreground">Bank transfer details</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Transfer the selected amount to this church account.
                  </p>
                </div>
                <TransferAmountBanner amount={amountValue} currency={campaign.currency} />
                <dl className="divide-y divide-border/60 rounded-xl border border-border/70 bg-card px-3.5 py-1">
                  {bankTransferDetails.accountHolderName ? (
                    <DetailRow label="Account holder" value={bankTransferDetails.accountHolderName} />
                  ) : null}
                  {bankTransferDetails.bankName ? (
                    <DetailRow label="Bank name" value={bankTransferDetails.bankName} />
                  ) : null}
                  {bankTransferDetails.accountNumber ? (
                    <DetailRow
                      label="Account number"
                      value={bankTransferDetails.accountNumber}
                      copyLabel={
                        bankTransferDetails.accountNumber.includes("•")
                          ? undefined
                          : "Account number"
                      }
                      emphasize
                    />
                  ) : null}
                  {bankTransferDetails.ifscCode ? (
                    <DetailRow
                      label="IFSC"
                      value={bankTransferDetails.ifscCode}
                      copyLabel="IFSC"
                      emphasize
                    />
                  ) : null}
                  {bankTransferDetails.branchName ? (
                    <DetailRow label="Branch" value={bankTransferDetails.branchName} />
                  ) : null}
                </dl>
                <ol className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--primary-subtle))] text-[11px] font-semibold text-primary">1</span>
                    <span>Transfer the selected donation amount to this church account.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--primary-subtle))] text-[11px] font-semibold text-primary">2</span>
                    <span>Copy the Bank Transaction Reference / UTR from your receipt.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--primary-subtle))] text-[11px] font-semibold text-primary">3</span>
                    <span>Return here and submit that reference below.</span>
                  </li>
                </ol>
                {selectedMethod?.instructions ? (
                  <p className="text-sm leading-relaxed text-muted-foreground">{selectedMethod?.instructions}</p>
                ) : null}
              </div>
            ) : null}
            <div className="space-y-3 rounded-xl border border-border/70 bg-background p-4">
              <div>
                <p className="text-sm font-semibold text-foreground">Confirm the amount transferred</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Keep the amount you selected, then enter the amount you actually sent if it is different.
                </p>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-3.5 py-2.5">
                <p className="text-sm text-muted-foreground">Intended amount</p>
                <p className="text-sm font-semibold tabular-nums text-foreground">
                  {amountValue > 0 ? formatDonationAmount(amountValue, campaign.currency) : "—"}
                </p>
              </div>
              <label className="block space-y-1.5 text-sm font-medium" htmlFor="transferred-amount">
                Amount transferred
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base text-muted-foreground">
                    {currencyPrefix}
                  </span>
                  <Input
                    id="transferred-amount"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="decimal"
                    value={transferredAmount}
                    onChange={(event) => {
                      setTransferredEdited(true);
                      setTransferredAmount(event.target.value);
                    }}
                    placeholder="Enter the amount you sent"
                    className={cn(fieldClassName, "pl-8")}
                  />
                </div>
              </label>
            </div>
            <label className="block space-y-1.5 text-sm font-medium" htmlFor="payment-reference">
              {referenceCopy.label}
              <Input
                id="payment-reference"
                value={paymentReference}
                onChange={(event) => setPaymentReference(event.target.value)}
                placeholder={referenceCopy.placeholder}
                className={fieldClassName}
              />
            </label>
            {submittedStatus === "awaiting_verification" ? (
              <div className="space-y-1 rounded-xl border border-border/70 bg-muted/30 px-3.5 py-3 text-sm">
                <p className="font-medium">Submitted · awaiting verification</p>
                <p className="text-muted-foreground">This is not a completed payment. The church still has to verify the reference.</p>
                <p>
                  {donorAcknowledgement ||
                    "Thank you for your generous support. Your contribution helps our church continue its mission and serve our community."}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-3.5 border-t border-border/60 pt-5">
          <p className="text-sm font-semibold text-foreground">Your details</p>

          {!isAnonymous ?
            <FormField
              control={form.control}
              name="donorName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className={labelClassName}>Full name</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Your name"
                      disabled={processing}
                      className={fieldClassName}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          : null}

          <FormField
            control={form.control}
            name="donorEmail"
            render={({ field }) => (
              <FormItem>
                <FormLabel className={labelClassName}>Email address</FormLabel>
                <FormControl>
                  <Input
                    type="email"
                    placeholder="you@example.com"
                    disabled={processing}
                    className={fieldClassName}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="isAnonymous"
            render={({ field }) => (
              <FormItem className="space-y-1.5">
                <div className="flex items-center gap-3 space-y-0">
                  <FormControl>
                    <input
                      type="checkbox"
                      className="size-4 rounded border border-border accent-primary"
                      checked={field.value}
                      disabled={processing}
                      onChange={(event) => field.onChange(event.target.checked)}
                    />
                  </FormControl>
                  <FormLabel className="text-sm font-medium text-foreground">
                    Donate anonymously
                  </FormLabel>
                </div>
                <p className="pl-7 text-xs text-muted-foreground">
                  Your name will not be shared publicly.
                </p>
              </FormItem>
            )}
          />
        </div>

        <button
          type="submit"
          disabled={processing}
          className={cn(
            "flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-semibold text-primary-foreground",
            "transition-colors hover:bg-[hsl(var(--primary-hover))]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            "disabled:cursor-not-allowed disabled:opacity-70"
          )}
        >
          {processing ?
            <>
              <Loader2 className="size-4 animate-spin" />
              Processing…
            </>
          : <>
              <Heart className="size-4" aria-hidden />
              {paysChurchDirectly
                ? `Submit ${formatDonationAmount(buttonAmount, campaign.currency)} for verification`
                : `Donate ${formatDonationAmount(buttonAmount, campaign.currency)}`}
              <ArrowRight className="size-4" aria-hidden />
            </>
          }
        </button>

        <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3.5" aria-hidden />
          {paysChurchDirectly ? "Church verifies this payment" : "Secure donation"}
        </p>
      </form>
    </Form>
  );
}
