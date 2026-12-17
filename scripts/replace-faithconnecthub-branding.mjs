import { readFileSync, writeFileSync } from "node:fs";

const files = [
  "messages/te.json",
  "messages/es.json",
  "messages/en.json",
  "src/config/app-sidebar-nav.ts",
  "src/app/global-error.tsx",
  "src/app/(super-admin)/super-admin/page.tsx",
  "tests/email-infrastructure.test.ts",
  "src/app/(super-admin)/super-admin/layout.tsx",
  "src/components/join/join-church-client.tsx",
  "src/app/(super-admin)/super-admin/content/page.tsx",
  "src/components/contact/contact-form.tsx",
  "src/components/auth/auth-loading.tsx",
  "src/app/(root)/videos/page.tsx",
  "src/app/(root)/terms/page.tsx",
  "src/app/api/subscription/invoices/route.ts",
  "src/app/(root)/songs/[id]/page.tsx",
  "src/app/(root)/songs/page.tsx",
  "src/components/application-error-state.tsx",
  "src/components/onboarding/church-onboarding-form.tsx",
  "src/app/api/subscription/billing-profile/route.ts",
  "src/components/super-admin/super-admin-platform-content-table.tsx",
  "src/components/super-admin/super-admin-platform-content-editors.tsx",
  "src/components/super-admin/super-admin-organization-access-controls.tsx",
  "src/components/subscription/trial-lifecycle-banner.tsx",
  "src/components/subscription/trial-expired-dialogs.tsx",
  "src/app/(root)/settings/notifications/page.tsx",
  "src/app/(firebase-auth)/_components/auth-platform-brand.tsx",
  "src/app/api/shepherd/chat/route.ts",
  "src/app/(root)/sermons/page.tsx",
  "src/app/(firebase-auth)/_components/auth-light-shell.tsx",
  "src/app/(root)/books/[id]/page.tsx",
  "src/app/(onboarding)/onboarding/plan/page.tsx",
  "src/app/(root)/books/page.tsx",
  "src/app/(onboarding)/onboarding/page.tsx",
  "src/app/(root)/privacy/page.tsx",
  "src/app/(root)/articles/page.tsx",
  "src/app/(root)/admin-worship-panel/churches/page.tsx",
  "src/app/(root)/events/page.tsx",
  "src/app/(root)/admin-worship-panel/organization/page.tsx",
  "src/app/(root)/donations/[id]/page.tsx",
  "src/app/(root)/admin-worship-panel/layout.tsx",
  "src/app/(root)/donations/page.tsx",
  "src/app/(root)/prayer-requests/page.tsx",
  "src/app/(root)/page.tsx",
  "src/app/(root)/dashboard/organization/page.tsx",
  "src/app/(root)/organization-suspended/page.tsx",
  "src/app/(root)/community/page.tsx",
  "src/components/shorts/short-action-rail.tsx",
  "src/app/(root)/dashboard/churches/page.tsx",
  "src/app/(root)/dashboard/layout.tsx",
  "src/app/admin-secret-xyz789/layout.tsx",
  "src/lib/event-calendar.ts",
  "src/lib/content/page-content-query.ts",
  "src/lib/content/content-scope.ts",
  "src/lib/email/email-service.ts",
  "src/lib/email/triggers.ts",
  "src/lib/firebase-notification-queries.ts",
  "src/lib/auth/membership-routing.ts",
  "src/emails/templates/admin-notification-email.tsx",
  "src/emails/templates/donation-thank-you-email.tsx",
  "src/emails/templates/welcome-email.tsx",
  "src/emails/templates/subscription-payment-email.tsx",
  "src/lib/shepherd/product-context.ts",
  "src/lib/postgres/shorts.ts",
  "src/lib/postgres/features.ts",
  "src/lib/subscription/billing-receipts.ts",
  "src/lib/subscription/receipt-pdf.ts",
  "src/lib/subscription/trial-lifecycle-server.ts",
];

let n = 0;
for (const file of files) {
  const before = readFileSync(file, "utf8");
  const after = before
    .replaceAll("FaithConnectHub", "FaithSouls")
    .replaceAll("https://faithconnecthub.com", "https://app.faithsouls.com");
  if (after !== before) {
    writeFileSync(file, after);
    n += 1;
  }
}
console.log(`updated ${n}`);
