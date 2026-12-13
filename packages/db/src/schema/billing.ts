import {
  SubscriptionPlan,
  SubscriptionProvider,
  SubscriptionStatus,
} from "@actnow/common";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { CURRENT_TIMESTAMP_MS, timestampMs } from "./helpers";

/**
 * Unified cross-platform subscription ledger:
 * Web (Stripe) + iOS (Apple via RevenueCat) + Android (Google Play via RevenueCat)
 */
export const billingSubscriptions = sqliteTable(
  "billing_subscription",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").default(SubscriptionProvider.STRIPE).notNull(), // stripe | apple | google | manual
    externalCustomerId: text("external_customer_id"),
    externalSubscriptionId: text("external_subscription_id").unique(),
    plan: text("plan").default(SubscriptionPlan.FREE).notNull(),
    cycle: text("cycle"), // weekly | monthly | yearly
    status: text("status").default(SubscriptionStatus.FREE).notNull(),
    eventAt: timestampMs("event_at"),
    currentPeriodEnd: timestampMs("current_period_end"),
    createdAt: timestampMs("created_at")
      .default(CURRENT_TIMESTAMP_MS)
      .notNull(),
    updatedAt: timestampMs("updated_at")
      .default(CURRENT_TIMESTAMP_MS)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("billing_sub_user_idx").on(table.userId)]
);

// Use the invoice ID as the idempotency key for payment attribution.
export const billingPayments = sqliteTable("billing_payment", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  amountCents: integer("amount_cents").notNull(),
  createdAt: timestampMs("created_at").default(CURRENT_TIMESTAMP_MS).notNull(),
});
