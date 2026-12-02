import "server-only";

import {
  createUserNotifications,
  createPublishNotifications,
  getArticleById,
  getDonationById,
  getDonationCampaignById,
  getEventById,
  listEventRegistrationEmailRecipients,
  getPrayerRequestById,
  getSongById,
  getSermonById,
  listContentEmailRecipients,
  listChurchAdminAppUsers,
  listPlatformSuperAdminEmailRecipients,
} from "@/lib/postgres/features";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { getUsersByIds } from "@/lib/postgres/session";
import { getShortById } from "@/lib/postgres/shorts";
import { getChurchById } from "@/lib/postgres/tenants";
import { formatEventDate } from "@/lib/event-firestore";
import {
  isPublicPrayerRequest,
} from "@/lib/prayer-request-firestore";
import { getSongArtistLine } from "@/lib/song-firestore";
import type { WorkspaceType } from "@/types/organization";

import { emailConfig, platformAdminNotificationRecipients } from "./config";
import { dispatchEmail, EmailService } from "./index";
import {
  canSendPreferenceEmail,
  normalizeEmailPreferences,
} from "./preferences";
import type { EmailPreferenceKey, SendEmailResult } from "./types";

export type ContentPublishEmailType =
  | "song"
  | "sermon"
  | "article"
  | "donation_campaign";

type EmailRecipient = { id: string; email: string; userName: string };

async function listEligibleChurchEmailRecipients(input: {
  churchId: string;
  preferenceKey?: EmailPreferenceKey;
  excludeClerkId?: string;
}): Promise<EmailRecipient[]> {
  const church = await getChurchById(input.churchId);
  if (!church?.organizationId) return [];

  const rows = await listContentEmailRecipients(
    input.churchId,
    church.organizationId
  );
  const exclude = input.excludeClerkId?.trim();
  const recipients = new Map<string, EmailRecipient>();

  for (const row of rows) {
    if (exclude && row.clerkId === exclude) continue;
    const email = row.email.trim();
    if (!email) continue;

    if (input.preferenceKey) {
      const preferences = normalizeEmailPreferences(row.emailPreferences);
      if (!canSendPreferenceEmail(preferences, input.preferenceKey)) continue;
    }

    const normalizedEmail = email.toLowerCase();
    if (!recipients.has(normalizedEmail)) {
      recipients.set(normalizedEmail, {
        id: row.id,
        email,
        userName: `${row.firstName} ${row.lastName}`.trim() || "Friend",
      });
    }
  }

  return [...recipients.values()];
}

async function sendEmailBatch(
  recipients: EmailRecipient[],
  send: (recipient: EmailRecipient) => Promise<SendEmailResult | void>
): Promise<void> {
  const batchSize = 25;
  for (let index = 0; index < recipients.length; index += batchSize) {
    const batch = recipients.slice(index, index + batchSize);
    const results = await Promise.allSettled(batch.map(send));
    for (const result of results) {
      if (result.status === "rejected") {
        const message =
          result.reason instanceof Error ? result.reason.message : "unknown";
        console.error("[email] recipient send failed", { error: message });
        continue;
      }
      const value = result.value;
      if (
        value &&
        typeof value === "object" &&
        "success" in value &&
        value.success === false
      ) {
        console.error("[email] recipient send unsuccessful", {
          error:
            "error" in value && typeof value.error === "string"
              ? value.error
              : "unknown",
        });
      }
    }
  }
}

function dispatchSuperAdminNotification(
  label: string,
  payload: Parameters<typeof EmailService.notifyAdmin>[0]
): void {
  dispatchEmail(label, async () => {
    const admins = await listPlatformSuperAdminEmailRecipients();
    const recipients = platformAdminNotificationRecipients(
      admins.map((admin) => admin.email)
    );
    const results = await Promise.allSettled(
      recipients.map((to) => EmailService.notifyAdminTo(to, payload))
    );
    for (const result of results) {
      if (result.status === "rejected") {
        console.error("[email] platform admin notification failed", {
          error: result.reason instanceof Error ? result.reason.message : "unknown",
        });
        continue;
      }
      if (result.value.success === false) {
        console.error("[email] platform admin notification unsuccessful", {
          error: result.value.error ?? "unknown",
        });
      }
    }
  });
}

export function triggerWelcomeEmails(input: {
  email: string;
  firstName?: string;
  lastName?: string;
  userId: string;
}): void {
  dispatchEmail("welcome", () =>
    EmailService.sendWelcomeEmail({
      to: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      userId: input.userId,
    })
  );

  dispatchEmail("admin-new-user", () =>
    EmailService.notifyAdmin({
      type: "new_user",
      title: "New user registered",
      summary: "A new user has joined FaithConnectHub.",
      details: {
        Name: `${input.firstName ?? ""} ${input.lastName ?? ""}`.trim() || "—",
        Email: input.email,
      },
      actionUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://faithconnecthub.com"}/dashboard/users`,
    })
  );
}

export function triggerOrganizationCreatedAdminEmail(input: {
  organizationId: string;
  organizationName: string;
  workspaceType: WorkspaceType;
  creatorUserId: string;
  creatorName: string;
  creatorEmail: string;
  churchName?: string;
}): void {
  const workspaceLabel =
    input.workspaceType === "multi_church_org"
      ? "Multi-Church Organization"
      : "Independent Church";

  const details: Record<string, string> = {
    "Organization name": input.organizationName.trim() || "—",
    "Organization type": workspaceLabel,
    "Creator name": input.creatorName.trim() || "—",
    "Creator email": input.creatorEmail.trim() || "—",
    "Organization ID": input.organizationId,
    "Created at": new Date().toISOString(),
  };

  if (input.churchName?.trim()) {
    details["Church name"] = input.churchName.trim();
  }

  dispatchEmail("organization-created", async () => {
    const creator = await getAppUserByClerkId(input.creatorUserId);
    const creatorEmail = creator?.email?.trim();
    if (!creatorEmail) return;
    const creatorName = `${creator?.firstName ?? ""} ${creator?.lastName ?? ""}`.trim();

    return EmailService.sendOrganizationCreatedEmail({
      to: creatorEmail,
      userName: creatorName || input.creatorName.trim() || "Friend",
      organizationName: input.organizationName,
      churchName: input.churchName,
      organizationId: input.organizationId,
    });
  });

  dispatchSuperAdminNotification("admin-organization-created", {
      type: "organization_created",
      title: "New organization created — FaithConnectHub",
      summary: `A new ${workspaceLabel} workspace was created.`,
      details,
      actionUrl: `${emailConfig.appUrl}/super-admin/organizations/${encodeURIComponent(input.organizationId)}`,
    });
}

export function triggerPrayerSubmittedEmails(input: {
  prayerId: string;
  prayerTitle: string;
  userId: string;
  userEmail: string;
  userName: string;
}): void {
  dispatchEmail("prayer-confirmation", () =>
    EmailService.sendPrayerConfirmation({
      to: input.userEmail,
      userName: input.userName,
      prayerTitle: input.prayerTitle,
      prayerId: input.prayerId,
      userId: input.userId,
    })
  );

  dispatchEmail("admin-prayer-submitted", () =>
    EmailService.notifyAdmin({
      type: "prayer_submitted",
      title: "New prayer request submitted",
      summary: "A prayer request is awaiting moderation.",
      details: {
        Title: input.prayerTitle,
        Submitter: input.userName,
        Email: input.userEmail,
      },
      actionUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://faithconnecthub.com"}/dashboard/content?tab=prayers`,
    })
  );
}

async function getChurchAdminUserIds(input: {
  churchId: string;
  organizationId?: string;
  excludeUserId?: string;
}): Promise<Array<{ userId: string; clerkId: string | null }>> {
  const churchId = input.churchId.trim();
  if (!churchId) return [];

  const admins = await listChurchAdminAppUsers(churchId, input.organizationId);
  const excludeUserId = input.excludeUserId?.trim();
  if (!excludeUserId) return admins;

  return admins.filter(
    (admin) => admin.clerkId !== excludeUserId && admin.userId !== excludeUserId
  );
}

export async function triggerPrayerRequestSubmittedNotifications(input: {
  prayerId: string;
  churchId: string;
  organizationId?: string;
  branchId?: string;
  submitterUserId: string;
  memberName: string;
  prayerTitle: string;
}): Promise<void> {
  try {
    const church = await getChurchById(input.churchId);
    if (!church?.organizationId) return;

    const admins = await getChurchAdminUserIds({
      churchId: input.churchId,
      organizationId: input.organizationId ?? church.organizationId,
      excludeUserId: input.submitterUserId,
    });

    if (admins.length === 0) return;

    await createUserNotifications({
      userIds: admins.map((admin) => admin.userId),
      type: "prayer_request_submitted",
      churchId: church.id,
      organizationId: church.organizationId ?? "",
      title: "New Prayer Request",
      message: `${input.memberName} submitted a prayer request and is waiting for review.`,
      contentTitle: input.prayerTitle.trim() || "Prayer request",
      contentId: input.prayerId,
    });
  } catch (error) {
    console.error("[notifications] prayer request submitted failed:", error);
  }
}

export async function canUserModerateChurchPrayers(input: {
  userId: string;
  churchId: string;
  organizationId?: string;
}): Promise<boolean> {
  const admins = await getChurchAdminUserIds({
    churchId: input.churchId,
    organizationId: input.organizationId,
  });
  return admins.some(
    (admin) => admin.clerkId === input.userId || admin.userId === input.userId
  );
}

export async function triggerPrayerApprovedMemberNotifications(
  prayerId: string
): Promise<void> {
  try {
    const prayer = await getPrayerRequestById(prayerId);
    if (!prayer) return;
    if (prayer.status !== "approved" || !isPublicPrayerRequest(prayer)) return;

    await createPublishNotifications({
      type: "prayer",
      contentId: prayer.id,
      contentTitle: prayer.title.trim() || "Prayer request",
      churchId: prayer.churchId,
    });
  } catch (error) {
    console.error("[notifications] prayer approved member notify failed:", error);
  }
}

export async function triggerPrayerApprovedEmail(prayerId: string): Promise<void> {
  try {
    const prayer = await getPrayerRequestById(prayerId);
    if (!prayer) return;

    const email = prayer.email?.trim();
    if (!email) return;

    await EmailService.sendPrayerApproved({
      to: email,
      userName: prayer.isAnonymous ? "Friend" : prayer.name || "Friend",
      prayerTitle: prayer.title,
      prayerId: prayer.id,
      userId: prayer.userId ?? "",
    });
  } catch (error) {
    console.error("[email] prayer approved trigger failed:", error);
  }
}

export function triggerPrayerApprovedEmailDispatch(prayerId: string): void {
  dispatchEmail("prayer-approved", () => triggerPrayerApprovedEmail(prayerId));
}

export async function triggerDonationCompletedEmails(
  donationId: string
): Promise<void> {
  try {
    const donation = await getDonationById(donationId);
    if (!donation || !donation.donorEmail?.trim()) return;

    const campaign = await getDonationCampaignById(donation.campaignId);
    const campaignTitle = campaign?.title ?? "Ministry Campaign";

    const amountLabel = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: donation.currency,
    }).format(donation.amount);

    const dateLabel = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    await EmailService.sendDonationReceipt({
      to: donation.donorEmail,
      donorName: donation.donorName,
      amount: amountLabel,
      donationId: donation.id,
      date: dateLabel,
      campaignTitle,
    });

    await EmailService.notifyAdmin({
      type: "donation_received",
      title: "New donation received",
      summary: "A donation has been completed successfully.",
      details: {
        Donor: donation.donorName,
        Amount: amountLabel,
        Campaign: campaignTitle,
        "Donation ID": donation.id,
      },
      actionUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://faithconnecthub.com"}/dashboard/content?tab=donations`,
    });
  } catch (error) {
    console.error("[email] donation trigger failed:", error);
  }
}

export async function triggerEventRegistrationEmails(input: {
  eventId: string;
  userId: string;
  userEmail: string;
  userName: string;
}): Promise<void> {
  try {
    const event = await getEventById(input.eventId);
    if (!event) return;

    const registrant = await getAppUserByClerkId(input.userId);
    await EmailService.sendEventRegistration({
      to: input.userEmail,
      userName: input.userName,
      eventTitle: event.title,
      eventDate: formatEventDate(event.eventDate),
      eventTime: event.eventTime,
      location: event.location,
      eventId: event.id,
      userId: registrant?.id ?? input.userId,
      idempotencyKey: `event-registration:${event.id}:${registrant?.id ?? input.userId}`,
    });

    await EmailService.notifyAdmin({
      type: "event_registration",
      title: "New event registration",
      summary: "Someone registered for an upcoming event.",
      details: {
        Event: event.title,
        Registrant: input.userName,
        Email: input.userEmail,
        Date: formatEventDate(event.eventDate),
      },
      actionUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://faithconnecthub.com"}/events/${event.id}`,
    });
  } catch (error) {
    console.error("[email] event registration trigger failed:", error);
  }
}

export async function triggerEventAnnouncementEmails(
  eventId: string,
  excludeClerkId?: string
): Promise<void> {
  try {
    const event = await getEventById(eventId);
    if (!event) {
      console.warn("[email] event announcement skipped: event not found", eventId);
      return;
    }

    if (event.status !== "published") {
      return;
    }

    const recipients = await listEligibleChurchEmailRecipients({
      churchId: event.churchId,
      preferenceKey: "event",
      excludeClerkId,
    });
    console.info("[email] event announcement", {
      eventId,
      recipientCount: recipients.length,
    });

    dispatchSuperAdminNotification("admin-event-published", {
      type: "content_published",
      title: "New event published",
      summary: `The event ${event.title} was published.`,
      details: { Event: event.title, "Event ID": event.id },
      actionUrl: `${emailConfig.appUrl}/events/${event.id}`,
    });

    await sendEmailBatch(recipients, (user) =>
        EmailService.sendEventAnnouncement({
          to: user.email,
          userName: user.userName,
          eventTitle: event.title,
          eventDate: formatEventDate(event.eventDate),
          eventTime: event.eventTime,
          location: event.location,
          description: event.description,
          eventId: event.id,
          userId: user.id,
          idempotencyKey: `event-announcement:${event.id}:${user.id}`,
        })
    );
  } catch (error) {
    console.error("[email] event announcement trigger failed:", error);
  }
}

export async function triggerEventDetailsUpdatedEmails(
  eventId: string
): Promise<void> {
  try {
    const event = await getEventById(eventId);
    if (!event || event.status !== "published") return;

    const registrants = await listEventRegistrationEmailRecipients(eventId);
    if (registrants.length === 0) return;

    const fingerprint = [
      event.title,
      event.eventDate,
      event.eventTime,
      event.location,
    ].join("|");

    await sendEmailBatch(
      registrants.map((row) => ({
        id: row.userId,
        email: row.email,
        userName: row.userName,
      })),
      (user) =>
        EmailService.sendEventAnnouncement({
          to: user.email,
          userName: user.userName,
          eventTitle: event.title,
          eventDate: formatEventDate(event.eventDate),
          eventTime: event.eventTime,
          location: event.location,
          description: event.description,
          eventId: event.id,
          userId: user.id,
          isUpdate: true,
          idempotencyKey: `event-update:${event.id}:${user.id}:${fingerprint}`,
        })
    );
  } catch (error) {
    console.error("[email] event update trigger failed:", error);
  }
}

export async function triggerContentAnnouncementEmails(
  type: ContentPublishEmailType,
  contentId: string,
  excludeClerkId?: string
): Promise<void> {
  try {
    switch (type) {
      case "song": {
        const song = await getSongById(contentId);
        if (!song || song.published === false) {
          console.info("[email] song announcement skipped", {
            contentId,
            reason: !song ? "not-found" : "unpublished",
          });
          return;
        }

        const artist = getSongArtistLine(song);
        const description = [artist, song.scriptureReference, song.category]
          .filter(Boolean)
          .join(" · ");

        const recipients = await listEligibleChurchEmailRecipients({
          churchId: song.churchId,
          preferenceKey: "song",
          excludeClerkId,
        });
        console.info("[email] song announcement", {
          contentId,
          recipientCount: recipients.length,
        });

        dispatchSuperAdminNotification("admin-song-published", {
          type: "content_published",
          title: "New song published",
          summary: `The song ${song.songTitle} was published.`,
          details: { Song: song.songTitle, "Song ID": song.id },
          actionUrl: `${emailConfig.appUrl}/songs/${song.id}`,
        });

        await sendEmailBatch(recipients, (user) =>
            EmailService.sendSongPublished({
              to: user.email,
              userName: user.userName,
              songTitle: song.songTitle,
              description,
              songId: song.id,
              userId: user.id,
            })
        );
        return;
      }

      case "sermon": {
        const sermon = await getSermonById(contentId);
        if (!sermon || !sermon.isPublished) {
          console.info("[email] sermon announcement skipped", {
            contentId,
            reason: !sermon ? "not-found" : "unpublished",
          });
          return;
        }

        const recipients = await listEligibleChurchEmailRecipients({
          churchId: sermon.churchId,
          preferenceKey: "sermon",
          excludeClerkId,
        });
        console.info("[email] sermon announcement", {
          contentId,
          recipientCount: recipients.length,
        });

        dispatchSuperAdminNotification("admin-sermon-published", {
          type: "content_published",
          title: "New sermon published",
          summary: `The sermon ${sermon.title} was published.`,
          details: { Sermon: sermon.title, "Sermon ID": sermon.id },
          actionUrl: `${emailConfig.appUrl}/sermons/${sermon.id}`,
        });

        await sendEmailBatch(recipients, (user) =>
            EmailService.sendSermonPublished({
              to: user.email,
              userName: user.userName,
              sermonTitle: sermon.title,
              speaker: sermon.speaker,
              scriptureReference: sermon.scriptureReference,
              sermonId: sermon.id,
              userId: user.id,
            })
        );
        return;
      }

      case "article": {
        const article = await getArticleById(contentId);
        if (!article || !article.isPublished) {
          console.info("[email] article announcement skipped", {
            contentId,
            reason: !article ? "not-found" : "unpublished",
          });
          return;
        }

        const recipients = await listEligibleChurchEmailRecipients({
          churchId: article.churchId,
          preferenceKey: "article",
          excludeClerkId,
        });
        console.info("[email] article announcement", {
          contentId,
          recipientCount: recipients.length,
        });

        dispatchSuperAdminNotification("admin-article-published", {
          type: "content_published",
          title: "New article published",
          summary: `The article ${article.title} was published.`,
          details: { Article: article.title, "Article ID": article.id },
          actionUrl: `${emailConfig.appUrl}/articles/${article.id}`,
        });

        await sendEmailBatch(recipients, (user) =>
            EmailService.sendArticlePublished({
              to: user.email,
              userName: user.userName,
              articleTitle: article.title,
              summary: article.shortDescription,
              articleId: article.id,
              userId: user.id,
            })
        );
        return;
      }

      case "donation_campaign": {
        const campaign = await getDonationCampaignById(contentId);
        if (!campaign || campaign.status !== "active") return;

        const goalAmount = new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: campaign.currency,
        }).format(campaign.targetAmount);

        const recipients = await listEligibleChurchEmailRecipients({
          churchId: campaign.churchId,
          preferenceKey: "donation",
          excludeClerkId,
        });
        console.info("[email] donation campaign announcement", {
          contentId,
          recipientCount: recipients.length,
        });

        dispatchSuperAdminNotification("admin-donation-campaign-published", {
          type: "content_published",
          title: "New giving campaign published",
          summary: `The giving campaign ${campaign.title} was published.`,
          details: { Campaign: campaign.title, "Campaign ID": campaign.id },
          actionUrl: `${emailConfig.appUrl}/donations/${campaign.id}`,
        });

        await sendEmailBatch(recipients, (user) =>
            EmailService.sendDonationCampaignAnnouncement({
              to: user.email,
              userName: user.userName,
              campaignTitle: campaign.title,
              goalAmount,
              description: campaign.description,
              campaignId: campaign.id,
              userId: user.id,
            })
        );
      }
    }
  } catch (error) {
    console.error(`[email] ${type} announcement trigger failed:`, error);
  }
}

export async function triggerShortPublishedEmails(
  shortId: string,
  excludeClerkId?: string
): Promise<void> {
  try {
    const short = await getShortById(shortId);
    if (!short?.publishedAt || !short.videoUrl) return;
    if (short.moderationStatus !== "published") return;

    if (!short.churchId || short.contentScope === "platform_public") return;

    const recipients = await listEligibleChurchEmailRecipients({
      churchId: short.churchId,
      excludeClerkId,
    });

    const caption = short.caption.trim() || "A new Short from your church";

    await sendEmailBatch(recipients, (user) =>
        EmailService.sendShortPublished({
          to: user.email,
          userName: user.userName,
          caption,
          shortId: short.id,
          userId: user.id,
        })
    );
  } catch (error) {
    console.error("[email] short published trigger failed:", error);
  }
}

export async function triggerShortPendingReviewNotifications(input: {
  shortId: string;
  churchId: string;
  organizationId: string;
  submitterUserId: string;
  caption: string;
}): Promise<void> {
  try {
    const church = await getChurchById(input.churchId);
    if (!church?.organizationId) return;

    const admins = await getChurchAdminUserIds({
      churchId: input.churchId,
      organizationId: input.organizationId || church.organizationId,
      excludeUserId: input.submitterUserId,
    });
    if (admins.length === 0) return;

    const [submitter] = await getUsersByIds([input.submitterUserId]);
    const memberName =
      `${submitter?.firstName ?? ""} ${submitter?.lastName ?? ""}`.trim() ||
      "A member";
    const caption = input.caption.trim() || "a Short";

    await createUserNotifications({
      userIds: admins.map((admin) => admin.userId),
      type: "short_pending_review",
      churchId: church.id,
      organizationId: church.organizationId,
      title: "Short awaiting review",
      message: `${memberName} submitted “${caption}” for review.`,
      contentTitle: caption,
      contentId: input.shortId,
    });
  } catch (error) {
    console.error("[notifications] short pending review failed:", error);
  }
}

export async function triggerShortReviewResultNotification(input: {
  shortId: string;
  churchId: string;
  organizationId: string;
  submitterUserId: string;
  approved: boolean;
  caption: string;
}): Promise<void> {
  try {
    if (!input.submitterUserId || !input.churchId) return;
    const caption = input.caption.trim() || "your Short";
    await createUserNotifications({
      userIds: [input.submitterUserId],
      type: "short_review_result",
      churchId: input.churchId,
      organizationId: input.organizationId,
      title: input.approved ? "Short approved" : "Short not approved",
      message: input.approved
        ? `Your Short “${caption}” is now published.`
        : `Your Short “${caption}” was not approved.`,
      contentTitle: caption,
      contentId: input.shortId,
    });
  } catch (error) {
    console.error("[notifications] short review result failed:", error);
  }
}

export async function triggerContactEmails(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
  organization?: string;
}): Promise<SendEmailResult> {
  const inboxResult = await EmailService.sendContactUsInbox({
    name: input.name,
    email: input.email,
    subject: input.subject,
    message: input.message,
    organization: input.organization,
  });

  if (inboxResult.success) {
    dispatchEmail("contact-confirmation", () =>
      EmailService.sendContactConfirmation({
        to: input.email,
        name: input.name,
        subject: input.subject,
      })
    );
  }

  return inboxResult;
}

export function triggerJoinRequestNotification(input: {
  organizationId: string;
  branchId: string;
  churchName: string;
  memberEmail: string;
  memberName: string;
  userId: string;
}): void {
  dispatchEmail("admin-join-request", async () => {
    const admins = await getChurchAdminUserIds({
      churchId: input.branchId,
      organizationId: input.organizationId,
      excludeUserId: input.userId,
    });
    const profiles = await getUsersByIds(admins.map((admin) => admin.userId));
    const recipients = [
      ...new Set(
        profiles
          .map((profile) => profile.email?.trim().toLowerCase() ?? "")
          .filter(Boolean)
      ),
    ];
    if (recipients.length === 0) {
      console.info("[email] join request skipped", {
        churchId: input.branchId,
        reason: "no-admin-recipients",
      });
      return { success: true };
    }

    return EmailService.notifyAdminTo(recipients, {
      type: "join_request",
      title: "New membership request",
      summary: `Someone requested to join ${input.churchName}.`,
      details: {
        Church: input.churchName,
        Name: input.memberName || "—",
        Email: input.memberEmail || "—",
      },
      actionUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://faithconnecthub.com"}/dashboard/church-settings?tab=members`,
    });
  });
}

export async function triggerJoinRequestAdminNotifications(input: {
  organizationId: string;
  churchId: string;
  churchName: string;
  memberName: string;
  requesterUserId: string;
}): Promise<void> {
  try {
    const admins = await getChurchAdminUserIds({
      churchId: input.churchId,
      organizationId: input.organizationId,
      excludeUserId: input.requesterUserId,
    });
    if (admins.length === 0) {
      console.info("[notifications] join request in-app skipped", {
        churchId: input.churchId,
        reason: "no-admins",
      });
      return;
    }

    const displayName = input.memberName.trim() || "A new member";
    await createUserNotifications({
      userIds: admins.map((admin) => admin.userId),
      type: "membership_request",
      churchId: input.churchId,
      organizationId: input.organizationId,
      title: "New membership request",
      message: `${displayName} requested to join ${input.churchName}.`,
      contentTitle: displayName,
      contentId: input.churchId,
    });
    console.info("[notifications] join request in-app", {
      churchId: input.churchId,
      recipientCount: admins.length,
    });
  } catch (error) {
    console.error("[notifications] join request admin notify failed", {
      churchId: input.churchId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

export async function triggerMembershipApprovedNotification(input: {
  userId: string;
  churchId: string;
  organizationId: string;
  branchId: string;
}): Promise<void> {
  try {
    const [church, appUser] = await Promise.all([
      getChurchById(input.churchId),
      getAppUserByClerkId(input.userId),
    ]);

    const churchName = church?.name?.trim() || "your church";
    const email = appUser?.email?.trim() ?? "";
    const memberName =
      `${appUser?.firstName ?? ""} ${appUser?.lastName ?? ""}`.trim() || "Friend";
    const message = `Your request to join ${churchName} has been approved. Welcome!`;

    if (appUser && church?.organizationId) {
      await createUserNotifications({
        userIds: [appUser.id],
        type: "membership_approved",
        churchId: church.id,
        organizationId: church.organizationId ?? "",
        title: "Membership Approved",
        message,
        contentTitle: churchName,
        contentId: input.branchId || church.id,
      });
    }

    if (email) {
      dispatchEmail("membership-approved", () =>
        EmailService.sendMembershipApproved({
          to: email,
          userName: memberName,
          churchName,
          userId: input.userId,
        })
      );
    }
  } catch (error) {
    console.error("[email] membership approved notification failed:", error);
  }
}
