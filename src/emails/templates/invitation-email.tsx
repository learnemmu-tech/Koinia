import { EmailButton } from "@/emails/components/email-button";
import { EmailNote, EmailText } from "@/emails/components/email-copy";
import { EmailLayout } from "@/emails/components/email-layout";

export function InvitationEmail({
  role,
  inviteLink,
  churchName,
  expiresInDays = 14,
}: {
  role: string;
  inviteLink: string;
  churchName?: string;
  expiresInDays?: number;
}) {
  const destination = churchName?.trim() || "a FaithSouls church workspace";
  return (
    <EmailLayout preview={`You're invited to join ${destination}`} eyebrow="Invitation" title="You're invited">
      <EmailText>
        A church administrator invited you to join {destination} as {role}.
      </EmailText>
      <EmailNote>
        This invitation link expires in {expiresInDays} days. If you were not expecting it, you can
        ignore this email.
      </EmailNote>
      <EmailButton href={inviteLink} label="Accept invitation" />
    </EmailLayout>
  );
}
