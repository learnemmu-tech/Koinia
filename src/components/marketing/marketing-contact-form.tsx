"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { contactFormSchema } from "@/lib/contact-validation";

type Status =
  | { state: "idle" }
  | { state: "sending" }
  | { state: "sent"; message: string }
  | { state: "error"; message: string };

export function MarketingContactForm() {
  const [status, setStatus] = useState<Status>({ state: "idle" });

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    const parsed = contactFormSchema.safeParse(data);
    if (!parsed.success) {
      setStatus({
        state: "error",
        message: parsed.error.issues[0]?.message ?? "Please check the form and try again.",
      });
      return;
    }

    setStatus({ state: "sending" });
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        setStatus({
          state: "error",
          message: body.error ?? "We couldn't send your message. Please try again.",
        });
        return;
      }
      form.reset();
      setStatus({
        state: "sent",
        message: body.message ?? "Thank you. Your message was delivered to our team.",
      });
    } catch {
      setStatus({ state: "error", message: "We couldn't send your message. Please try again." });
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5 rounded-[10px] border border-border bg-card p-6 sm:p-8">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contact-name">Your name</Label>
          <Input id="contact-name" name="name" autoComplete="name" required maxLength={100} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-email">Email</Label>
          <Input id="contact-email" name="email" type="email" autoComplete="email" required />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-organization">Church or ministry (optional)</Label>
        <Input id="contact-organization" name="organization" autoComplete="organization" maxLength={120} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-subject">Subject</Label>
        <Input id="contact-subject" name="subject" required maxLength={150} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-message">Message</Label>
        <Textarea id="contact-message" name="message" required rows={6} maxLength={2000} />
      </div>
      <div aria-live="polite" className="min-h-6 text-sm">
        {status.state === "sent" ? <p className="text-success">{status.message}</p> : null}
        {status.state === "error" ? <p className="text-error">{status.message}</p> : null}
      </div>
      <Button type="submit" disabled={status.state === "sending"} className="w-full sm:w-auto">
        {status.state === "sending" ? "Sending…" : "Send message"}
      </Button>
    </form>
  );
}
