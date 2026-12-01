import { EmailNote, EmailText } from "@/emails/components/email-copy";
import { EmailLayout } from "@/emails/components/email-layout";

export function SecurityAlertEmail({
  userName,
  summary,
}: {
  userName: string;
  summary: string;
}) {
  return (
    <EmailLayout
      preview="Security notice for your FaithSouls account"
      eyebrow="Security"
      title="Security notice"
    >
      <EmailText>Hi {userName}, {summary}</EmailText>
      <EmailNote>
        If you did not take this action, sign in and review your account security settings. This
        message is transactional and cannot be turned off.
      </EmailNote>
    </EmailLayout>
  );
}
