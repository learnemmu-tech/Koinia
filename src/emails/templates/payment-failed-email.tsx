import { EmailButton } from "@/emails/components/email-button";
import { EmailNote, EmailText } from "@/emails/components/email-copy";
import { EmailLayout } from "@/emails/components/email-layout";
import { emailConfig } from "@/lib/email/config";

export function PaymentFailedEmail({
  organizationName,
  planName,
}: {
  organizationName: string;
  planName: string;
}) {
  return (
    <EmailLayout
      preview="A subscription payment could not be completed"
      eyebrow="Billing"
      title="Payment unsuccessful"
    >
      <EmailText>
        We could not complete a payment for {organizationName}&apos;s {planName} subscription.
      </EmailText>
      <EmailNote>
        No extra charge was created by this notice. Update your payment method from billing if you
        still want the subscription.
      </EmailNote>
      <EmailButton href={`${emailConfig.appUrl}/dashboard/billing`} label="Open billing" />
    </EmailLayout>
  );
}
