"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

const TYPES = [
  ["access", "Access"],
  ["correction", "Correction"],
  ["deletion", "Deletion"],
  ["export", "Export"],
  ["complaint", "Complaint"],
  ["consent_withdrawal", "Withdraw optional consent"],
] as const;

const fieldClass =
  "mt-1.5 w-full rounded-lg border border-border bg-card px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function PrivacyRequestForm() {
  const [status, setStatus] = useState<string | null>(null);

  return (
    <section
      aria-labelledby="privacy-request-heading"
      data-print-hidden
      className="mb-10 overflow-hidden rounded-xl border border-border bg-card shadow-dropdown"
    >
      <div className="border-b border-border bg-surface-raised px-5 py-5 sm:px-7">
        <h2 id="privacy-request-heading" className="font-heading text-xl font-semibold tracking-tight">
          Submit a request
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Requests are reviewed and processed manually. Submitting this form does not automatically change,
          delete, or export any data. You need to be signed in to your own account.
        </p>
      </div>
      <form
        className="space-y-5 px-5 py-6 sm:px-7"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          let response: Response;
          try {
            response = await fetch("/api/legal/privacy-requests", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                requestType: form.get("requestType"),
                details: form.get("details"),
              }),
            });
          } catch {
            setStatus("The request could not be submitted. Try again.");
            return;
          }
          if (response.ok) {
            setStatus("Request submitted.");
            return;
          }
          if (response.status === 401) {
            setStatus("Sign in with your own account to submit a request.");
            return;
          }
          if (response.status === 409) {
            setStatus("Your account is not ready to submit a request yet.");
            return;
          }
          setStatus("The request could not be submitted. Try again.");
        }}
      >
        <label className="block text-sm font-medium">
          Request type
          <select name="requestType" className={`${fieldClass} h-11`}>
            {TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Details
          <textarea
            name="details"
            required
            rows={5}
            aria-describedby="privacy-request-hint"
            className={`${fieldClass} py-2.5 font-normal`}
          />
        </label>
        <p id="privacy-request-hint" className="!mt-2 text-[13px] leading-5 text-muted-foreground">
          Describe what you are asking for. Do not include passwords or payment card details.
        </p>
        <Button type="submit" className="w-full sm:w-auto">
          Submit request
        </Button>
        <p role="status" className="text-sm font-medium empty:!mt-0">
          {status}
        </p>
      </form>
    </section>
  );
}
