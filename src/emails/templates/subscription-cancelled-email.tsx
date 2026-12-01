import { EmailButton } from "@/emails/components/email-button";
import { EmailNote, EmailText } from "@/emails/components/email-copy";
import { EmailLayout } from "@/emails/components/email-layout";
import { emailConfig } from "@/lib/email/config";

export function SubscriptionCancelledEmail({
  organizationName,
  planName,
  accessEndsOn,
}: {
  organizationName: string;
  planName: string;
  accessEndsOn?: string | null;
}) {
  return (
    <EmailLayout
      preview="Your subscription cancellation is confirmed"
      eyebrow="Billing"
      title="Subscription cancelled"
    >
      <EmailText>
        The {planName} subscription for {organizationName} is set to cancel.
        {accessEndsOn ? ` Paid access continues until ${accessEndsOn}.` : ""}
      </EmailText>
      <EmailNote>You can review billing details in your workspace at any time.</EmailNote>
      <EmailButton href={`${emailConfig.appUrl}/dashboard/billing`} label="Open billing" />
    </EmailLayout>
  );
}
