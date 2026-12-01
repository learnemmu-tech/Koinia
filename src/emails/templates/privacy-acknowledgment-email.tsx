import { EmailNote, EmailText } from "@/emails/components/email-copy";
import { EmailLayout } from "@/emails/components/email-layout";

export function PrivacyAcknowledgmentEmail({
  name,
}: {
  name: string;
}) {
  return (
    <EmailLayout
      preview="We received your privacy request"
      eyebrow="Privacy"
      title="Privacy request received"
    >
      <EmailText>
        Hi {name}, we received your privacy inquiry. The privacy team will review it and reply to
        this email address.
      </EmailText>
      <EmailNote>
        Do not include extra personal data unless we ask for it. This acknowledgment is not a
        marketing message.
      </EmailNote>
    </EmailLayout>
  );
}
