import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { CURRENT_TIMESTAMP_MS, timestampMs } from "./helpers";

export const REFERRAL_LINK_STATUSES = ["active", "paused"] as const;
export type ReferralLinkStatus = (typeof REFERRAL_LINK_STATUSES)[number];

export const REFERRAL_PLATFORMS = [
  "youtube",
  "tiktok",
  "instagram",
  "x",
  "blog",
  "other",
] as const;
export type ReferralPlatform = (typeof REFERRAL_PLATFORMS)[number];

export const REFERRAL_COUNTRIES = ["US", "BR", "JP", "KR", "ES", "CN"] as const;
export type ReferralCountry = (typeof REFERRAL_COUNTRIES)[number];

export const referralLinks = sqliteTable(
  "referral_links",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    partnerName: text("partner_name").notNull(),
    country: text("country").default("US").notNull(),
    platform: text("platform").default("youtube").notNull(),
    contactInfo: text("contact_info"),
    landingPath: text("landing_path").default("/").notNull(),
    commissionRateBps: integer("commission_rate_bps").default(2000).notNull(),
    promoCode: text("promo_code"),
    status: text("status", { enum: REFERRAL_LINK_STATUSES })
      .default("active")
      .notNull(),
    notes: text("notes"),
    createdAt: timestampMs("created_at")
      .default(CURRENT_TIMESTAMP_MS)
      .notNull(),
    updatedAt: timestampMs("updated_at")
      .default(CURRENT_TIMESTAMP_MS)
      .notNull(),
  },
  (table) => [
    uniqueIndex("referral_links_code_unique").on(table.code),
    index("referral_links_status_idx").on(table.status),
    index("referral_links_country_platform_idx").on(
      table.country,
      table.platform
    ),
  ]
);

export const referralClicks = sqliteTable(
  "referral_clicks",
  {
    id: text("id").primaryKey(),
    linkId: text("link_id")
      .notNull()
      .references(() => referralLinks.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    ipHash: text("ip_hash"),
    country: text("country"),
    referrer: text("referrer"),
    userAgent: text("user_agent"),
    landingUrl: text("landing_url"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    createdAt: timestampMs("created_at")
      .default(CURRENT_TIMESTAMP_MS)
      .notNull(),
  },
  (table) => [
    index("referral_clicks_link_id_idx").on(table.linkId),
    index("referral_clicks_code_idx").on(table.code),
    index("referral_clicks_created_at_idx").on(table.createdAt),
  ]
);

export const referralAttributions = sqliteTable(
  "referral_attributions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    linkId: text("link_id").references(() => referralLinks.id, {
      onDelete: "set null",
    }),
    code: text("code").notNull(),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    attributedAt: timestampMs("attributed_at")
      .default(CURRENT_TIMESTAMP_MS)
      .notNull(),
    convertedAt: timestampMs("converted_at"),
    totalRevenueCents: integer("total_revenue_cents").default(0).notNull(),
    commissionCents: integer("commission_cents").default(0).notNull(),
    updatedAt: timestampMs("updated_at")
      .default(CURRENT_TIMESTAMP_MS)
      .notNull(),
  },
  (table) => [
    uniqueIndex("referral_attributions_user_id_unique").on(table.userId),
    index("referral_attributions_code_idx").on(table.code),
    index("referral_attributions_link_id_idx").on(table.linkId),
  ]
);

export type ReferralLink = typeof referralLinks.$inferSelect;
export type NewReferralLink = typeof referralLinks.$inferInsert;
export type ReferralClick = typeof referralClicks.$inferSelect;
export type NewReferralClick = typeof referralClicks.$inferInsert;
export type ReferralAttribution = typeof referralAttributions.$inferSelect;
export type NewReferralAttribution = typeof referralAttributions.$inferInsert;
