import {
  mapRevenueCatCycle,
  mapRevenueCatPlan,
} from "@actnow/common/store-products";
import { getSnapshotFromBillingSubscriptions } from "@actnow/auth/subscription-snapshot";
import {
  SubscriptionCycle,
  type SubscriptionCycleType,
  SubscriptionPlan,
  type SubscriptionPlanType,
  SubscriptionProvider,
  type SubscriptionProviderType,
  SubscriptionStatus,
  type SubscriptionStatusType,
} from "@actnow/common";
import { getEnvValue } from "@actnow/common/runtime-env";
import {
  and,
  desc,
  eq,
  isNull,
  lt,
  lte,
  or,
  recordEventLog,
  sql,
} from "@actnow/db";
import { user } from "@actnow/db/schema/auth";
import {
  billingPayments,
  billingSubscriptions,
} from "@actnow/db/schema/billing";
import {
  referralAttributions,
  referralLinks,
} from "@actnow/db/schema/referrals";
import { z } from "zod";
import type { ApiDb } from "../lib/context-types";

export const DEFAULT_REFERRAL_COMMISSION_RATE_BPS = 2000;

/**
 * Pure affiliate commission calculator in cents.
 * `commissionRateBps` uses basis points (2000 = 20.00%).
 */
export function calculateReferralCommissionCents(
  amountPaidCents: number,
  commissionRateBps?: number | null
): number {
  if (!Number.isFinite(amountPaidCents) || amountPaidCents <= 0) {
    return 0;
  }
  const rateBps =
    typeof commissionRateBps === "number" &&
    Number.isFinite(commissionRateBps) &&
    commissionRateBps >= 0
      ? Math.min(commissionRateBps, 10_000)
      : DEFAULT_REFERRAL_COMMISSION_RATE_BPS;

  return Math.round((amountPaidCents * rateBps) / 10_000);
}

/** D1 executes a batch as one transaction. Key by invoice rather than event
 * because Stripe can send distinct events for the same payment. */
async function creditReferralCommissionForPayment(
  db: ApiDb,
  userId: string,
  invoiceId: string,
  amountCents: number
) {
  const [attribution] = await db
    .select({
      id: referralAttributions.id,
      rate: referralLinks.commissionRateBps,
    })
    .from(referralAttributions)
    .innerJoin(referralLinks, eq(referralLinks.id, referralAttributions.linkId))
    .where(eq(referralAttributions.userId, userId))
    .limit(1);

  const now = new Date();
  const payment = db
    .insert(billingPayments)
    .values({ id: invoiceId, userId, amountCents, createdAt: now })
    .onConflictDoNothing({ target: billingPayments.id });
  if (!attribution) {
    await payment;
    return;
  }

  const commission = calculateReferralCommissionCents(
    amountCents,
    attribution.rate
  );
  await db.batch([
    db
      .update(referralAttributions)
      .set({
        totalRevenueCents: sql`${referralAttributions.totalRevenueCents} + ${amountCents}`,
        commissionCents: sql`${referralAttributions.commissionCents} + ${commission}`,
        convertedAt: sql`COALESCE(${referralAttributions.convertedAt}, ${now.getTime()})`,
        updatedAt: now,
      })
      .where(
        and(
          eq(referralAttributions.id, attribution.id),
          sql`NOT EXISTS (SELECT 1 FROM ${billingPayments} WHERE ${billingPayments.id} = ${invoiceId})`
        )
      ),
    payment,
  ]);
}

export interface SyncUserSubscriptionInput {
  userId: string;
  provider: SubscriptionProviderType;
  externalCustomerId?: string | null;
  externalSubscriptionId: string;
  eventAt: Date;
  plan: SubscriptionPlanType;
  cycle: SubscriptionCycleType | null;
  status: SubscriptionStatusType;
  currentPeriodEnd: Date | null;
}

export async function syncUserSubscription(
  db: ApiDb,
  input: SyncUserSubscriptionInput
) {
  const now = new Date();

  const { userId, provider, externalSubscriptionId, ...details } = input;
  // Do not move a purchase to a different account on redelivery. Compare
  // provider timestamps inside the upsert, not in a racy prior SELECT.
  const [applied] = await db
    .insert(billingSubscriptions)
    .values({
      ...input,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: billingSubscriptions.externalSubscriptionId,
      set: { ...details, updatedAt: now },
      setWhere: and(
        eq(billingSubscriptions.userId, userId),
        eq(billingSubscriptions.provider, provider),
        or(
          isNull(billingSubscriptions.eventAt),
          lt(billingSubscriptions.eventAt, input.eventAt)
        )
      ),
    })
    .returning({ id: billingSubscriptions.id });

  if (applied) {
    await recordEventLog(db, {
      eventType: "SUBSCRIPTION_UPDATED",
      source: "webhook",
      userId,
      targetType: "subscription",
      targetId: applied.id,
      summary: `${provider}: ${details.plan} · ${details.status}`,
      metadata: {
        provider,
        plan: details.plan,
        status: details.status,
        cycle: details.cycle,
      },
    });
  }

  // Reconcile cross-platform entitlements (Stripe + Apple + Google) so an expired
  // subscription on one platform does not revoke an active subscription on another.
  const allSubs = await db
    .select({
      externalSubscriptionId: billingSubscriptions.externalSubscriptionId,
      externalCustomerId: billingSubscriptions.externalCustomerId,
      updatedAt: billingSubscriptions.updatedAt,
      provider: billingSubscriptions.provider,
      plan: billingSubscriptions.plan,
      status: billingSubscriptions.status,
      cycle: billingSubscriptions.cycle,
      currentPeriodEnd: billingSubscriptions.currentPeriodEnd,
    })
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, input.userId))
    .orderBy(desc(billingSubscriptions.updatedAt));

  const snapshot = getSnapshotFromBillingSubscriptions(allSubs, now);

  // Reconcile even on retries: an earlier delivery may have failed after the
  // upsert. Read identifiers from stored records, never from a rejected event.
  const latest = allSubs[0];
  if (
    !latest ||
    !allSubs.some(
      (sub) =>
        sub.externalSubscriptionId === externalSubscriptionId &&
        sub.provider === provider
    )
  ) {
    return snapshot;
  }
  const stripe = allSubs.find(
    (sub) => sub.provider === SubscriptionProvider.STRIPE
  );
  const mobile = allSubs.find(
    (sub) =>
      sub.provider === SubscriptionProvider.APPLE ||
      sub.provider === SubscriptionProvider.GOOGLE
  );
  await db
    .update(user)
    .set({
      subscriptionProvider: snapshot.provider ?? null,
      subscriptionPlan: snapshot.plan,
      subscriptionStatus: snapshot.status,
      subscriptionCycle: snapshot.cycle,
      subscriptionCurrentPeriodEnd: snapshot.currentPeriodEnd,
      subscriptionUpdatedAt: latest.updatedAt,
      updatedAt: sql`max(${user.updatedAt}, ${latest.updatedAt.getTime()})`,
      stripeCustomerId: stripe?.externalCustomerId ?? undefined,
      revenueCatAppUserId: mobile?.externalCustomerId ?? undefined,
    })
    .where(
      and(
        eq(user.id, userId),
        // Keep retries idempotent, but allow repair after a failed user write.
        or(
          isNull(user.subscriptionUpdatedAt),
          lte(user.subscriptionUpdatedAt, latest.updatedAt)
        ),
        sql`NOT EXISTS (SELECT 1 FROM ${billingSubscriptions} WHERE ${billingSubscriptions.userId} = ${userId} AND ${billingSubscriptions.updatedAt} > ${latest.updatedAt.getTime()})`
      )
    );

  return snapshot;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}

/**
 * Verifies a Stripe `Stripe-Signature` header using Web Crypto API (`crypto.subtle`),
 * compatible with Cloudflare Workers and Node 24+.
 */
export async function verifyStripeSignature(
  rawBody: string,
  sigHeader: string,
  secret: string,
  toleranceSeconds = 300
): Promise<boolean> {
  if (!sigHeader || !secret) return false;

  let timestampStr = "";
  const signatures: string[] = [];

  for (const part of sigHeader.split(",")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === "t" && !timestampStr) {
      timestampStr = val;
    } else if (key === "v1" && val) {
      signatures.push(val);
    }
  }

  if (!/^\d+$/.test(timestampStr) || signatures.length === 0) return false;

  const timestamp = Number.parseInt(timestampStr, 10);
  if (!Number.isFinite(timestamp)) return false;

  if (toleranceSeconds > 0) {
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - timestamp) > toleranceSeconds) {
      return false;
    }
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signedPayload = `${timestampStr}.${rawBody}`;
  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(signedPayload)
  );
  const expectedHex = bytesToHex(new Uint8Array(signatureBuffer));

  return signatures.some((sig) => constantTimeEqual(sig, expectedHex));
}

export const STRIPE_PRICE_KEYS = [
  "pro_weekly",
  "pro_monthly",
  "pro_yearly",
  "pro_plus_monthly",
  "pro_plus_yearly",
] as const;
export type StripePriceKey = (typeof STRIPE_PRICE_KEYS)[number];

export function stripePriceId(key: StripePriceKey): string {
  return getEnvValue(`STRIPE_PRICE_${key.toUpperCase()}`);
}

export function resolvePlanFromPriceKey(priceKey?: string | null): {
  plan: SubscriptionPlanType;
  cycle: SubscriptionCycleType | null;
} | null {
  switch (priceKey) {
    case "pro_weekly":
      return { plan: SubscriptionPlan.PRO, cycle: SubscriptionCycle.WEEKLY };
    case "pro_monthly":
      return { plan: SubscriptionPlan.PRO, cycle: SubscriptionCycle.MONTHLY };
    case "pro_yearly":
      return { plan: SubscriptionPlan.PRO, cycle: SubscriptionCycle.YEARLY };
    case "pro_plus_monthly":
      return {
        plan: SubscriptionPlan.PRO_PLUS,
        cycle: SubscriptionCycle.MONTHLY,
      };
    case "pro_plus_yearly":
      return {
        plan: SubscriptionPlan.PRO_PLUS,
        cycle: SubscriptionCycle.YEARLY,
      };
    default:
      return null;
  }
}

export function resolveStripePriceId(priceId?: string | null) {
  if (!priceId) return null;
  return resolvePlanFromPriceKey(
    STRIPE_PRICE_KEYS.find((key) => stripePriceId(key) === priceId)
  );
}

function mapStripeStatus(status?: string | null): SubscriptionStatusType {
  switch (status?.toLowerCase()) {
    case "active":
      return SubscriptionStatus.ACTIVE;
    case "trialing":
      return SubscriptionStatus.TRIALING;
    case "past_due":
    case "unpaid":
    case "incomplete":
      return SubscriptionStatus.PAST_DUE;
    case "canceled":
    case "incomplete_expired":
      return SubscriptionStatus.CANCELED;
    default:
      return SubscriptionStatus.FREE;
  }
}

function toDateFromUnixSeconds(value?: number | null): Date | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return new Date(value * 1000);
}

const id = z.string().min(1);
const metadata = z
  .object({ userId: id.optional(), priceKey: id.optional() })
  .nullish();
const subscriptionDetails = z
  .object({ subscription: id.nullish(), metadata })
  .nullish();
const unixSeconds = z.int().positive().max(8_640_000_000_000);

export const stripeWebhookSchema = z.object({
  id,
  created: unixSeconds,
  livemode: z.boolean().optional(),
  type: id,
  data: z.object({
    object: z.object({
      id,
      metadata,
      status: z.string().nullish(),
      customer: id.nullish(),
      mode: z.string().nullish(),
      client_reference_id: id.nullish(),
      subscription: id.nullish(),
      subscription_details: subscriptionDetails,
      parent: z.object({ subscription_details: subscriptionDetails }).nullish(),
      amount_paid: z.int().nullish(),
      currency: z.string().nullish(),
      current_period_end: unixSeconds.nullish(),
      trial_end: unixSeconds.nullish(),
      items: z
        .object({
          data: z.array(
            z.object({
              current_period_end: unixSeconds.nullish(),
              price: z.object({ id }).nullish(),
            })
          ),
        })
        .nullish(),
    }),
  }),
});
export type StripeWebhookEvent = z.infer<typeof stripeWebhookSchema>;

async function resolveStripeUserId(
  db: ApiDb,
  stripeCustomerId: string,
  subscriptionId: string,
  metadataUserId?: string | null
) {
  // Prefer an existing association to metadata. Never bind a customer to
  // another account if the subscription and user hints disagree.
  const [byCustomer] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.stripeCustomerId, stripeCustomerId))
    .limit(1);
  if (byCustomer) {
    return metadataUserId && byCustomer.id !== metadataUserId
      ? null
      : byCustomer.id;
  }
  const [bySub] = await db
    .select({ userId: billingSubscriptions.userId })
    .from(billingSubscriptions)
    .where(
      and(
        eq(billingSubscriptions.externalSubscriptionId, subscriptionId),
        eq(billingSubscriptions.externalCustomerId, stripeCustomerId),
        eq(billingSubscriptions.provider, SubscriptionProvider.STRIPE)
      )
    )
    .limit(1);
  if (bySub) return bySub.userId;
  if (!metadataUserId) return null;
  const [found] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, metadataUserId), isNull(user.stripeCustomerId)))
    .limit(1);
  return found?.id ?? null;
}

const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

export async function handleStripeWebhookEvent(
  db: ApiDb,
  event: StripeWebhookEvent
): Promise<{ handled: boolean; eventType: string }> {
  const obj = event.data.object;
  const eventType = event.type;
  const ignored = { handled: false, eventType };
  const customer = obj.customer;
  if (
    !customer ||
    (getEnvValue("ACTNOW_RUNTIME_ENV") === "production" && !event.livemode)
  )
    return ignored;

  if (
    eventType === "checkout.session.completed" ||
    eventType === "checkout.session.async_payment_succeeded"
  ) {
    // Completion can precede payment, and a late delivery must not reactivate
    // canceled access. Only subscription lifecycle events grant entitlements.
    if (
      obj.mode !== "subscription" ||
      !obj.subscription ||
      !obj.metadata?.userId ||
      obj.metadata.userId !== obj.client_reference_id ||
      !resolvePlanFromPriceKey(obj.metadata.priceKey)
    )
      return ignored;
    await db
      .update(user)
      .set({ stripeCustomerId: customer, updatedAt: new Date() })
      .where(
        and(eq(user.id, obj.metadata.userId), isNull(user.stripeCustomerId))
      );
    return { handled: true, eventType };
  }

  if (SUBSCRIPTION_EVENTS.has(eventType)) {
    const deleted = eventType === "customer.subscription.deleted";
    const item = obj.items?.data[0];
    // Portal switches leave the original price key in subscription metadata.
    // A supplied but unknown live price must never implicitly grant Pro.
    const resolved = item?.price?.id
      ? resolveStripePriceId(item.price.id)
      : resolvePlanFromPriceKey(obj.metadata?.priceKey);
    if (!deleted && (!resolved || !obj.status)) return ignored;
    const userId = await resolveStripeUserId(
      db,
      customer,
      obj.id,
      obj.metadata?.userId
    );
    if (!userId) return ignored;
    // Stripe timestamps have second precision. Prefer updates to creation
    // and deletion to both when they occur within the same second.
    const priority = deleted
      ? 2
      : eventType === "customer.subscription.created"
        ? 0
        : 1;
    await syncUserSubscription(db, {
      userId,
      provider: SubscriptionProvider.STRIPE,
      externalCustomerId: customer,
      externalSubscriptionId: obj.id,
      eventAt: new Date(event.created * 1000 + priority),
      plan: deleted || !resolved ? SubscriptionPlan.FREE : resolved.plan,
      cycle: resolved?.cycle ?? null,
      status: deleted
        ? SubscriptionStatus.CANCELED
        : mapStripeStatus(obj.status),
      currentPeriodEnd: toDateFromUnixSeconds(
        obj.current_period_end ?? item?.current_period_end ?? obj.trial_end
      ),
    });
    return { handled: true, eventType };
  }

  if (eventType === "invoice.paid") {
    // Stripe moved subscription details under `parent` in the Basil API.
    const details =
      obj.parent?.subscription_details ?? obj.subscription_details;
    const subscriptionId = obj.subscription ?? details?.subscription;
    if (
      !subscriptionId ||
      !obj.amount_paid ||
      obj.amount_paid < 0 ||
      obj.currency !== "usd"
    )
      return ignored;
    const userId = await resolveStripeUserId(
      db,
      customer,
      subscriptionId,
      details?.metadata?.userId ?? obj.metadata?.userId
    );
    if (!userId) return ignored;
    await creditReferralCommissionForPayment(
      db,
      userId,
      obj.id,
      obj.amount_paid
    );
    return { handled: true, eventType };
  }

  // A failed invoice can still be retried. Reconcile past_due from Stripe's
  // subscription.updated status rather than revoking on invoice.payment_failed.
  return ignored;
}

const unixMillis = z.int().positive().max(8_640_000_000_000_000);
export const revenueCatWebhookSchema = z.object({
  event: z.object({
    id,
    type: id,
    event_timestamp_ms: unixMillis,
    environment: id.nullish(),
    app_user_id: id.nullish(),
    original_app_user_id: id.nullish(),
    store: id.nullish(),
    product_id: id.nullish(),
    entitlement_ids: z.array(id).nullish(),
    entitlement_id: id.nullish(),
    period_type: id.nullish(),
    expiration_at_ms: unixMillis.nullish(),
    original_transaction_id: id.nullish(),
  }),
});
export type RevenueCatWebhookPayload = z.infer<typeof revenueCatWebhookSchema>;

const SUPPORTED_RC_EVENTS = new Set([
  "INITIAL_PURCHASE",
  "RENEWAL",
  "PRODUCT_CHANGE",
  "UNCANCELLATION",
  "CANCELLATION",
  "EXPIRATION",
  "BILLING_ISSUE",
]);

function mapRevenueCatStore(
  store?: string | null
): SubscriptionProviderType | null {
  switch (store?.toUpperCase()) {
    case "PLAY_STORE":
      return SubscriptionProvider.GOOGLE;
    case "APP_STORE":
    case "MAC_APP_STORE":
      return SubscriptionProvider.APPLE;
    default:
      return null;
  }
}

export async function handleRevenueCatWebhookEvent(
  db: ApiDb,
  payload: RevenueCatWebhookPayload
): Promise<{ handled: boolean; eventType: string }> {
  const event = payload.event;
  const provider = mapRevenueCatStore(event.store);
  if (
    (getEnvValue("ACTNOW_RUNTIME_ENV") === "production" &&
      event.environment !== "PRODUCTION") ||
    !SUPPORTED_RC_EVENTS.has(event.type) ||
    !provider ||
    !event.original_transaction_id
  ) {
    return { handled: false, eventType: event.type };
  }

  const appUserId = [event.app_user_id, event.original_app_user_id].find(
    (v): v is string => Boolean(v && !v.startsWith("$RCAnonymousID:"))
  );

  if (!appUserId) {
    return { handled: false, eventType: event.type };
  }

  const [matchedUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(or(eq(user.id, appUserId), eq(user.revenueCatAppUserId, appUserId)))
    .limit(1);

  if (!matchedUser) {
    return { handled: false, eventType: event.type };
  }

  const cycle = mapRevenueCatCycle(event.product_id);
  const currentPeriodEnd = event.expiration_at_ms
    ? new Date(event.expiration_at_ms)
    : null;
  const externalSubscriptionId = `rc_${provider}_${event.original_transaction_id}`;

  let plan: SubscriptionPlanType | null = mapRevenueCatPlan(
    event.product_id,
    event.entitlement_ids,
    event.entitlement_id
  );
  let status: SubscriptionStatusType;

  switch (event.type) {
    case "INITIAL_PURCHASE":
    case "RENEWAL":
    case "PRODUCT_CHANGE":
    case "UNCANCELLATION":
      status =
        event.period_type?.toUpperCase() === "TRIAL"
          ? SubscriptionStatus.TRIALING
          : SubscriptionStatus.ACTIVE;
      break;
    case "CANCELLATION":
      // Turning off auto-renewal is not an immediate revocation.
      status =
        event.expiration_at_ms &&
        event.expiration_at_ms > event.event_timestamp_ms
          ? event.period_type === "TRIAL"
            ? SubscriptionStatus.TRIALING
            : SubscriptionStatus.ACTIVE
          : SubscriptionStatus.CANCELED;
      break;
    case "BILLING_ISSUE":
      status = SubscriptionStatus.PAST_DUE;
      break;
    case "EXPIRATION":
    default:
      plan = SubscriptionPlan.FREE;
      status = SubscriptionStatus.FREE;
      break;
  }

  if (!plan) return { handled: false, eventType: event.type };
  await syncUserSubscription(db, {
    userId: matchedUser.id,
    provider,
    externalCustomerId: appUserId,
    eventAt: new Date(event.event_timestamp_ms),
    externalSubscriptionId,
    plan,
    cycle,
    status,
    currentPeriodEnd,
  });

  return { handled: true, eventType: event.type };
}
