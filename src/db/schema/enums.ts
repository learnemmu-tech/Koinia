import { pgEnum } from "drizzle-orm/pg-core";

export const platformRoleEnum = pgEnum("platform_role", [
  "user",
  "admin",
  "super_admin",
]);

export type PlatformRole = (typeof platformRoleEnum.enumValues)[number];

export const workspaceTypeEnum = pgEnum("workspace_type", [
  "independent_church",
  "multi_church_org",
]);

export const organizationStatusEnum = pgEnum("organization_status", [
  "active",
  "suspended",
  "trial",
]);

export const organizationMembershipRoleEnum = pgEnum(
  "organization_membership_role",
  ["owner", "org_admin"]
);

export const organizationMembershipStatusEnum = pgEnum(
  "organization_membership_status",
  ["active", "invited", "suspended"]
);

export const churchMembershipRoleEnum = pgEnum("church_membership_role", [
  "church_admin",
  "leader",
  "editor",
  "member",
  "volunteer",
]);

export const churchMembershipStatusEnum = pgEnum("church_membership_status", [
  "pending",
  "active",
  "rejected",
  "suspended",
  "removed",
  "invited",
]);

export const enrollmentModeEnum = pgEnum("enrollment_mode", [
  "open",
  "approval_required",
  "invite_only",
  "closed",
]);

export const invitationStatusEnum = pgEnum("invitation_status", [
  "pending",
  "accepted",
  "expired",
  "revoked",
]);

export const invitationDeliveryMethodEnum = pgEnum("invitation_delivery_method", [
  "email",
  "link",
]);

export const invitationRoleEnum = pgEnum("invitation_role", [
  "org_admin",
  "church_admin",
  "leader",
  "editor",
  "member",
  "volunteer",
]);

export const planIdEnum = pgEnum("plan_id", [
  "free",
  "starter",
  "professional",
  "enterprise",
]);

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "active",
  "trialing",
  "past_due",
  "canceled",
  "incomplete",
]);

export const billingIntervalEnum = pgEnum("billing_interval", [
  "monthly",
  "yearly",
]);

export const songCategoryEnum = pgEnum("song_category", [
  "Worship",
  "Praise",
  "Christmas",
  "Easter",
  "Youth",
  "Choir",
  "Special Event",
]);

export const eventTypeEnum = pgEnum("event_type", [
  "Sunday Service",
  "Prayer Meeting",
  "Youth Fellowship",
  "Bible Study",
  "Conference",
  "Special Event",
  "Other",
]);

export const eventStatusEnum = pgEnum("event_status", ["draft", "published"]);

export const eventInvitationStatusEnum = pgEnum("event_invitation_status", [
  "pending",
  "accepted",
  "rejected",
]);

export const prayerRequestStatusEnum = pgEnum("prayer_request_status", [
  "pending",
  "approved",
  "rejected",
]);

export const prayerRequestCategoryEnum = pgEnum("prayer_request_category", [
  "general",
  "health",
  "family",
  "finances",
  "salvation",
  "guidance",
  "thanksgiving",
  "other",
]);

export const donationCampaignStatusEnum = pgEnum("donation_campaign_status", [
  "active",
  "inactive",
]);

export const donationCurrencyEnum = pgEnum("donation_currency", ["INR", "USD"]);

export const paymentProviderEnum = pgEnum("payment_provider", [
  "stripe",
  "razorpay",
  "church_direct",
]);

export const donationReceivingMethodEnum = pgEnum("donation_receiving_method", [
  "upi_qr",
  "upi_id",
  "bank_transfer",
  "offline",
]);

export const donationVerificationStatusEnum = pgEnum(
  "donation_verification_status",
  ["awaiting_verification", "verified", "rejected", "cancelled"]
);

export const donationRecordSourceEnum = pgEnum("donation_record_source", [
  "gateway",
  "member_submission",
  "admin_offline",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "completed",
  "failed",
  "cancelled",
]);

export const storedObjectVisibilityEnum = pgEnum("stored_object_visibility", [
  "public_read",
  "private",
]);

export const storedObjectStatusEnum = pgEnum("stored_object_status", [
  "pending",
  "ready",
  "failed",
  "deleting",
]);

export const storedObjectPurposeEnum = pgEnum("stored_object_purpose", [
  "image",
  "audio",
  "video",
]);

export const notificationTypeEnum = pgEnum("notification_type", [
  "song",
  "article",
  "sermon",
  "event",
  "prayer",
  "prayer_request_submitted",
  "membership_approved",
  "membership_request",
  "book",
  "trial_lifecycle",
  "short_pending_review",
  "short_review_result",
  "group_invitation",
  "subscription",
  "donation_request_submitted",
  "donation_request_decision",
  "event_invitation",
  "security",
]);

export const favoriteItemTypeEnum = pgEnum("favorite_item_type", [
  "song",
  "sermon",
  "article",
  "event",
]);

export const recentlyViewedItemTypeEnum = pgEnum("recently_viewed_item_type", [
  "song",
  "sermon",
  "article",
]);

export const shortCategoryEnum = pgEnum("short_category", [
  "Worship",
  "Sermon",
  "Prayer",
  "Bible",
  "Testimony",
  "Encouragement",
  "Church Life",
  "Events",
  "Other",
]);

export const shortVisibilityEnum = pgEnum("short_visibility", [
  "church",
  "public",
]);

export const shortModerationStatusEnum = pgEnum("short_moderation_status", [
  "draft",
  "pending_review",
  "published",
  "rejected",
]);

export type ShortModerationStatus =
  (typeof shortModerationStatusEnum.enumValues)[number];

export const churchVideoProviderEnum = pgEnum("church_video_provider", [
  "youtube",
  "vimeo",
  "instagram",
  "facebook",
]);

export type ChurchVideoProvider =
  (typeof churchVideoProviderEnum.enumValues)[number];

export const churchGroupStatusEnum = pgEnum("church_group_status", [
  "active",
  "archived",
]);

export type ChurchGroupStatus =
  (typeof churchGroupStatusEnum.enumValues)[number];

export const churchGroupInvitationStatusEnum = pgEnum(
  "church_group_invitation_status",
  ["pending", "accepted", "declined"]
);

export type ChurchGroupInvitationStatus =
  (typeof churchGroupInvitationStatusEnum.enumValues)[number];

export const churchGroupMemberRoleEnum = pgEnum("church_group_member_role", [
  "owner",
  "admin",
  "member",
]);

export type ChurchGroupMemberRole =
  (typeof churchGroupMemberRoleEnum.enumValues)[number];

export const contentScopeEnum = pgEnum("content_scope", [
  "organization",
  "platform_public",
]);

export type ContentScope = (typeof contentScopeEnum.enumValues)[number];

export const bookStatusEnum = pgEnum("book_status", [
  "draft",
  "published",
  "archived",
]);

export const bookVisibilityEnum = pgEnum("book_visibility", [
  "public",
  "members_only",
]);

export const bookTypeEnum = pgEnum("book_type", [
  "digital",
  "physical",
  "both",
]);

export const bookDigitalAccessModeEnum = pgEnum("book_digital_access_mode", [
  "free",
  "paid",
]);

export const bookDigitalEntitlementSourceEnum = pgEnum(
  "book_digital_entitlement_source",
  ["purchase", "grant"]
);

export const bookOrderPaymentStatusEnum = pgEnum("book_order_payment_status", [
  "pending",
  "paid",
  "failed",
  "refunded",
  "cancelled",
]);

export const bookOrderFulfillmentStatusEnum = pgEnum(
  "book_order_fulfillment_status",
  ["pending", "processing", "shipped", "delivered", "cancelled"]
);

export type BookStatus = (typeof bookStatusEnum.enumValues)[number];
export type BookVisibility = (typeof bookVisibilityEnum.enumValues)[number];
export type BookType = (typeof bookTypeEnum.enumValues)[number];
export type BookDigitalAccessMode =
  (typeof bookDigitalAccessModeEnum.enumValues)[number];
export type BookOrderPaymentStatus =
  (typeof bookOrderPaymentStatusEnum.enumValues)[number];
export type BookOrderFulfillmentStatus =
  (typeof bookOrderFulfillmentStatusEnum.enumValues)[number];
