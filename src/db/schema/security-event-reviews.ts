import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { securityEvents } from "./security-events";
import { users } from "./tenants";

export const securityEventReviews = pgTable(
  "security_event_reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    securityEventId: uuid("security_event_id")
      .notNull()
      .references(() => securityEvents.id, { onDelete: "cascade" }),
    reviewerUserId: uuid("reviewer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    audience: text("audience").notNull(),
    organizationId: uuid("organization_id"),
    churchId: uuid("church_id"),
    status: text("status").notNull().default("acknowledged"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("security_event_reviews_event_reviewer_audience_unique").on(
      table.securityEventId,
      table.reviewerUserId,
      table.audience
    ),
    check(
      "security_event_reviews_audience_check",
      sql`${table.audience} in ('church_admin','billing_admin','super_admin')`
    ),
    check(
      "security_event_reviews_status_check",
      sql`${table.status} in ('acknowledged')`
    ),
    index("security_event_reviews_event_id_idx").on(table.securityEventId),
    index("security_event_reviews_reviewer_user_id_idx").on(table.reviewerUserId),
  ]
);
