import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { churches, organizations } from "./tenants";

export const churchCustomDomains = pgTable(
  "church_custom_domains",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    churchId: uuid("church_id")
      .notNull()
      .references(() => churches.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    hostname: text("hostname").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    status: text("status").notNull().default("pending_dns"),
    verificationStatus: text("verification_status").notNull().default("pending"),
    sslStatus: text("ssl_status").notNull().default("pending"),
    verificationMethod: text("verification_method"),
    vercelName: text("vercel_name"),
    dnsRecords: jsonb("dns_records").$type<
      Array<{
        type: string;
        name: string;
        value: string;
        ttl?: number | null;
      }>
    >(),
    lastError: text("last_error"),
    verifiedAt: timestamp("verified_at", { withTimezone: true, mode: "date" }),
    connectedAt: timestamp("connected_at", { withTimezone: true, mode: "date" }),
    lastCheckedAt: timestamp("last_checked_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("church_custom_domains_hostname_uidx").on(table.hostname),
    index("church_custom_domains_church_id_idx").on(table.churchId),
    index("church_custom_domains_status_idx").on(table.status),
  ]
);
