import "server-only";

import { AdminNotificationEmail } from "@/emails/templates/admin-notification-email";
import { ArticlePublishedEmail } from "@/emails/templates/article-published-email";
import { ContactConfirmationEmail } from "@/emails/templates/contact-confirmation-email";
import { DonationCampaignEmail } from "@/emails/templates/donation-campaign-email";
import { DonationThankYouEmail } from "@/emails/templates/donation-thank-you-email";
import { EventAnnouncementEmail } from "@/emails/templates/event-announcement-email";
import { EventRegistrationEmail } from "@/emails/templates/event-registration-email";
import { GroupInvitationEmail } from "@/emails/templates/group-invitation-email";
import { MembershipApprovedEmail } from "@/emails/templates/membership-approved-email";
import { OrganizationCreatedEmail } from "@/emails/templates/organization-created-email";
import { PrayerApprovedEmail } from "@/emails/templates/prayer-approved-email";
import { PrayerConfirmationEmail } from "@/emails/templates/prayer-confirmation-email";
import { SermonPublishedEmail } from "@/emails/templates/sermon-published-email";
import { ShortPublishedEmail } from "@/emails/templates/short-published-email";
import { SongPublishedEmail } from "@/emails/templates/song-published-email";
import { TrialLifecycleEmail } from "@/emails/templates/trial-lifecycle-email";
import { WelcomeEmail } from "@/emails/templates/welcome-email";
import { InvitationEmail } from "@/emails/templates/invitation-email";
import { PaymentFailedEmail } from "@/emails/templates/payment-failed-email";
import { PrivacyAcknowledgmentEmail } from "@/emails/templates/privacy-acknowledgment-email";
import { SecurityAlertEmail } from "@/emails/templates/security-alert-email";
import { SubscriptionCancelledEmail } from "@/emails/templates/subscription-cancelled-email";
import { SubscriptionPaymentEmail } from "@/emails/templates/subscription-payment-email";

import { emailConfig } from "./config";
import { sendEmail } from "./send-email";
import { shouldSendUserEmail } from "./user-preferences-server";
import type { AdminNotificationPayload, SendEmailResult } from "./types";
import { env } from "@/lib/env";

function resolveContactInbox(): string | null {
  const dedicated = env.CONTACT_EMAIL?.trim();
  if (dedicated) return dedicated;

  const adminFallback = env.ADMIN_NOTIFICATION_EMAIL?.trim();
  if (adminFallback) {
    console.warn(
      "[email] CONTACT_EMAIL is not set — using ADMIN_NOTIFICATION_EMAIL for Contact Us."
    );
    return adminFallback;
  }

  return null;
}

function formatDisplayName(firstName?: string, lastName?: string): string {
  const name = `${firstName ?? ""} ${lastName ?? ""}`.trim();
  return name || "Friend";
}

export const EmailService = {
  async sendWelcomeEmail(input: {
    to: string;
    firstName?: string;
    lastName?: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    const userName = formatDisplayName(input.firstName, input.lastName);
    return sendEmail({
      to: input.to,
      subject: `Welcome to ${emailConfig.appName}`,
      react: WelcomeEmail({ userName }),
      templateId: "welcome",
      userId: input.userId,
      idempotencyKey: input.userId ? `welcome:${input.userId}` : undefined,
    });
  },

  async sendOrganizationCreatedEmail(input: {
    to: string;
    userName: string;
    organizationName: string;
    churchName?: string;
    organizationId: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: "Welcome to FaithSouls — Your Organization Is Ready",
      react: OrganizationCreatedEmail({
        userName: input.userName,
        organizationName: input.organizationName,
        churchName: input.churchName,
        organizationId: input.organizationId,
      }),
      templateId: "organization_created",
      organizationId: input.organizationId,
    });
  },

  async sendGroupInvitation(input: {
    to: string;
    userName: string;
    inviterName: string;
    groupName: string;
    churchName: string;
    groupId: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: `You're invited to join ${input.groupName}`,
      react: GroupInvitationEmail({
        userName: input.userName,
        inviterName: input.inviterName,
        groupName: input.groupName,
        churchName: input.churchName,
        actionUrl: `${emailConfig.appUrl}/groups/${encodeURIComponent(input.groupId)}`,
      }),
      templateId: "group_invitation",
    });
  },

  async sendMembershipApproved(input: {
    to: string;
    userName: string;
    churchName: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: `Welcome to ${input.churchName}`,
      react: MembershipApprovedEmail({
        userName: input.userName,
        churchName: input.churchName,
      }),
      templateId: "membership_approved",
      userId: input.userId,
    });
  },

  async sendPrayerConfirmation(input: {
    to: string;
    userName: string;
    prayerTitle: string;
    prayerId: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    if (input.userId) {
      const allowed = await shouldSendUserEmail(input.userId, "prayer");
      if (!allowed) {
        return { success: true };
      }
    }

    return sendEmail({
      to: input.to,
      subject: "Prayer request received — FaithConnectHub",
      react: PrayerConfirmationEmail({
        userName: input.userName,
        prayerTitle: input.prayerTitle,
        prayerId: input.prayerId,
      }),
      templateId: "prayer_confirmation",
      userId: input.userId,
    });
  },

  async sendPrayerApproved(input: {
    to: string;
    userName: string;
    prayerTitle: string;
    prayerId: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    if (input.userId) {
      const allowed = await shouldSendUserEmail(input.userId, "prayer");
      if (!allowed) {
        return { success: true };
      }
    }

    return sendEmail({
      to: input.to,
      subject: "Your prayer request is now live",
      react: PrayerApprovedEmail({
        userName: input.userName,
        prayerTitle: input.prayerTitle,
        prayerId: input.prayerId,
      }),
      templateId: "prayer_approved",
      userId: input.userId,
    });
  },

  async sendDonationReceipt(input: {
    to: string;
    donorName: string;
    amount: string;
    donationId: string;
    date: string;
    campaignTitle: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    if (input.userId) {
      const allowed = await shouldSendUserEmail(input.userId, "donation");
      if (!allowed) {
        return { success: true };
      }
    }

    return sendEmail({
      to: input.to,
      subject: "Thank you for your donation",
      react: DonationThankYouEmail({
        donorName: input.donorName,
        amount: input.amount,
        donationId: input.donationId,
        date: input.date,
        campaignTitle: input.campaignTitle,
      }),
      templateId: "donation_receipt",
      userId: input.userId,
      idempotencyKey: `donation-receipt:${input.donationId}`,
    });
  },

  async sendEventRegistration(input: {
    to: string;
    userName: string;
    eventTitle: string;
    eventDate: string;
    eventTime?: string;
    location?: string;
    eventId: string;
    userId?: string;
    idempotencyKey?: string;
  }): Promise<SendEmailResult> {
    if (input.userId) {
      const allowed = await shouldSendUserEmail(input.userId, "event");
      if (!allowed) {
        return { success: true };
      }
    }

    return sendEmail({
      to: input.to,
      subject: `You're registered: ${input.eventTitle}`,
      react: EventRegistrationEmail({
        userName: input.userName,
        eventTitle: input.eventTitle,
        eventDate: input.eventDate,
        eventTime: input.eventTime,
        location: input.location,
        eventId: input.eventId,
      }),
      templateId: "event_registration",
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
    });
  },

  async sendEventAnnouncement(input: {
    to: string;
    userName: string;
    eventTitle: string;
    eventDate: string;
    eventTime?: string;
    location?: string;
    description: string;
    eventId: string;
    userId?: string;
    isUpdate?: boolean;
    idempotencyKey?: string;
  }): Promise<SendEmailResult> {
    if (input.userId) {
      const allowed = await shouldSendUserEmail(input.userId, "event");
      if (!allowed) {
        return { success: true };
      }
    }

    return sendEmail({
      to: input.to,
      subject: input.isUpdate
        ? `Event update: ${input.eventTitle}`
        : `New event: ${input.eventTitle}`,
      react: EventAnnouncementEmail({
        userName: input.userName,
        eventTitle: input.eventTitle,
        eventDate: input.eventDate,
        eventTime: input.eventTime,
        location: input.location,
        description: input.description,
        eventId: input.eventId,
        isUpdate: input.isUpdate,
      }),
      templateId: "event_announcement",
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
    });
  },

  async sendSongPublished(input: {
    to: string;
    userName: string;
    songTitle: string;
    description: string;
    songId: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    if (input.userId) {
      const allowed = await shouldSendUserEmail(input.userId, "song");
      if (!allowed) return { success: true };
    }

    return sendEmail({
      to: input.to,
      subject: `New song: ${input.songTitle}`,
      react: SongPublishedEmail({
        userName: input.userName,
        songTitle: input.songTitle,
        description: input.description,
        songId: input.songId,
      }),
      templateId: "song_published",
      userId: input.userId,
      idempotencyKey: `song-published:${input.songId}:${input.userId ?? input.to}`,
    });
  },

  async sendSermonPublished(input: {
    to: string;
    userName: string;
    sermonTitle: string;
    speaker: string;
    scriptureReference: string;
    sermonId: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    if (input.userId) {
      const allowed = await shouldSendUserEmail(input.userId, "sermon");
      if (!allowed) return { success: true };
    }

    return sendEmail({
      to: input.to,
      subject: `New sermon: ${input.sermonTitle}`,
      react: SermonPublishedEmail({
        userName: input.userName,
        sermonTitle: input.sermonTitle,
        speaker: input.speaker,
        scriptureReference: input.scriptureReference,
        sermonId: input.sermonId,
      }),
      templateId: "sermon_published",
      userId: input.userId,
      idempotencyKey: `sermon-published:${input.sermonId}:${input.userId ?? input.to}`,
    });
  },

  async sendArticlePublished(input: {
    to: string;
    userName: string;
    articleTitle: string;
    summary: string;
    articleId: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    if (input.userId) {
      const allowed = await shouldSendUserEmail(input.userId, "article");
      if (!allowed) return { success: true };
    }

    return sendEmail({
      to: input.to,
      subject: `New article: ${input.articleTitle}`,
      react: ArticlePublishedEmail({
        userName: input.userName,
        articleTitle: input.articleTitle,
        summary: input.summary,
        articleId: input.articleId,
      }),
      templateId: "article_published",
      userId: input.userId,
      idempotencyKey: `article-published:${input.articleId}:${input.userId ?? input.to}`,
    });
  },

  async sendShortPublished(input: {
    to: string;
    userName: string;
    caption: string;
    shortId: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    const titleLine =
      input.caption
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean) || "A new Short";

    return sendEmail({
      to: input.to,
      subject: `New Short: ${titleLine}`.slice(0, 180),
      react: ShortPublishedEmail({
        userName: input.userName,
        caption: input.caption,
        shortId: input.shortId,
      }),
      templateId: "short_published",
      userId: input.userId,
      idempotencyKey: `short-published:${input.shortId}:${input.userId ?? input.to}`,
    });
  },

  async sendDonationCampaignAnnouncement(input: {
    to: string;
    userName: string;
    campaignTitle: string;
    goalAmount: string;
    description: string;
    campaignId: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    if (input.userId) {
      const allowed = await shouldSendUserEmail(input.userId, "donation");
      if (!allowed) return { success: true };
    }

    return sendEmail({
      to: input.to,
      subject: `New giving campaign: ${input.campaignTitle}`,
      react: DonationCampaignEmail({
        userName: input.userName,
        campaignTitle: input.campaignTitle,
        goalAmount: input.goalAmount,
        description: input.description,
        campaignId: input.campaignId,
      }),
      templateId: "donation_campaign",
      userId: input.userId,
      idempotencyKey: `donation-campaign:${input.campaignId}:${input.userId ?? input.to}`,
    });
  },

  async sendContactConfirmation(input: {
    to: string;
    name: string;
    subject: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: "We received your message",
      react: ContactConfirmationEmail({
        name: input.name,
        subject: input.subject,
      }),
      templateId: "contact_confirmation",
    });
  },

  /** Inbox delivery for Contact Us only — does not change admin notification recipients. */
  async sendContactUsInbox(input: {
    name: string;
    email: string;
    subject: string;
    message: string;
    organization?: string;
  }): Promise<SendEmailResult> {
    const inbox = resolveContactInbox();
    if (!inbox) {
      console.error(
        "[email] No CONTACT_EMAIL or ADMIN_NOTIFICATION_EMAIL — Contact Us inbox send skipped."
      );
      return { success: false, error: "Contact inbox is not configured" };
    }

    return sendEmail({
      to: inbox,
      replyTo: input.email,
      subject: `New Contact Us Message — ${input.subject}`,
      react: AdminNotificationEmail({
        title: `New Contact Us Message — ${input.subject}`,
        summary: "A visitor submitted the Contact Us form.",
        details: {
          Name: input.name,
          "Visitor Email": input.email,
          Organization: input.organization || "—",
          Subject: input.subject,
          Message: input.message,
        },
      }),
      templateId: "contact_inbox",
    });
  },

  async notifyAdmin(payload: AdminNotificationPayload): Promise<SendEmailResult> {
    return this.notifyAdminTo(emailConfig.adminEmail, payload);
  },

  async notifyAdminTo(
    to: string | string[],
    payload: AdminNotificationPayload
  ): Promise<SendEmailResult> {
    return sendEmail({
      to,
      subject: `[Admin] ${payload.title}`,
      react: AdminNotificationEmail({
        title: payload.title,
        summary: payload.summary,
        details: payload.details,
        actionUrl: payload.actionUrl,
      }),
      templateId: "admin_notification",
    });
  },

  async sendTrialLifecycleEmail(input: {
    to: string | string[];
    title: string;
    message: string;
    actionLabel: string;
    actionUrl: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: input.title,
      react: TrialLifecycleEmail(input),
      templateId: "trial_lifecycle",
    });
  },

  async sendChurchInvitation(input: {
    to: string;
    role: string;
    inviteLink: string;
    churchName?: string;
    expiresInDays?: number;
    organizationId?: string;
    idempotencyKey?: string;
  }): Promise<SendEmailResult> {
    const churchName = input.churchName?.trim();
    return sendEmail({
      to: input.to,
      subject: churchName
        ? `You're invited to join ${churchName} on FaithSouls`
        : "You're invited to join FaithSouls",
      react: InvitationEmail({
        role: input.role,
        inviteLink: input.inviteLink,
        churchName,
        expiresInDays: input.expiresInDays,
      }),
      templateId: "church_invitation",
      organizationId: input.organizationId,
      idempotencyKey: input.idempotencyKey,
    });
  },

  async sendSecurityAlert(input: {
    to: string;
    userName: string;
    summary: string;
    userId?: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: "Security notice for your FaithSouls account",
      react: SecurityAlertEmail({
        userName: input.userName,
        summary: input.summary,
      }),
      templateId: "security_alert",
      userId: input.userId,
    });
  },

  async sendPrivacyAcknowledgment(input: {
    to: string;
    name: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: "We received your privacy request",
      react: PrivacyAcknowledgmentEmail({ name: input.name }),
      templateId: "privacy_acknowledgment",
    });
  },

  async sendPaymentFailed(input: {
    to: string;
    organizationName: string;
    planName: string;
    organizationId?: string;
    idempotencyKey?: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: "A FaithSouls subscription payment could not be completed",
      react: PaymentFailedEmail({
        organizationName: input.organizationName,
        planName: input.planName,
      }),
      templateId: "payment_failed",
      organizationId: input.organizationId,
      idempotencyKey: input.idempotencyKey,
    });
  },

  async sendSubscriptionCancelled(input: {
    to: string;
    organizationName: string;
    planName: string;
    accessEndsOn?: string | null;
    organizationId?: string;
    idempotencyKey?: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: "Your FaithSouls subscription cancellation is confirmed",
      react: SubscriptionCancelledEmail({
        organizationName: input.organizationName,
        planName: input.planName,
        accessEndsOn: input.accessEndsOn,
      }),
      templateId: "subscription_cancelled",
      organizationId: input.organizationId,
      idempotencyKey: input.idempotencyKey,
    });
  },

  async sendSubscriptionPaymentNotice(input: {
    to: string;
    organizationName: string;
    planName: string;
    amount: string;
    currency: string;
    billingInterval: string;
    paymentDate: string;
    paymentId: string;
    subscriptionId?: string | null;
    status: string;
    nextBillingDate?: string | null;
    invoiceUrl?: string | null;
    recurring?: boolean;
    organizationId?: string;
  }): Promise<SendEmailResult> {
    return sendEmail({
      to: input.to,
      subject: input.recurring
        ? "Your FaithSouls subscription payment was received"
        : "Your FaithSouls subscription is now active",
      react: SubscriptionPaymentEmail({
        organizationName: input.organizationName,
        planName: input.planName,
        amount: input.amount,
        currency: input.currency,
        billingInterval: input.billingInterval,
        paymentDate: input.paymentDate,
        paymentId: input.paymentId,
        subscriptionId: input.subscriptionId,
        status: input.status,
        nextBillingDate: input.nextBillingDate,
        invoiceUrl: input.invoiceUrl,
        billingUrl: `${emailConfig.appUrl}/dashboard/billing`,
        recurring: input.recurring,
      }),
      templateId: input.recurring ? "payment_successful" : "subscription_activated",
      organizationId: input.organizationId,
      idempotencyKey: `billing-payment:${input.paymentId}`,
    });
  },
};
