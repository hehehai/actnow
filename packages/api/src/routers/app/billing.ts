import { getAppBaseUrl } from "@actnow/auth/env";
import { getSnapshotFromBillingSubscriptions } from "@actnow/auth/subscription-snapshot";
import {
  isSubscriptionEntitled,
  isTrialEligiblePlan,
  normalizeSubscriptionPlan,
  normalizeSubscriptionStatus,
  SUBSCRIPTION_PLAN_FEATURES,
  SubscriptionPlan,
  SubscriptionProvider,
  SubscriptionStatus,
} from "@actnow/common";
import { getEnvValue } from "@actnow/common/runtime-env";
import { and, desc, eq } from "@actnow/db";
import { user } from "@actnow/db/schema/auth";
import { billingSubscriptions } from "@actnow/db/schema/billing";
import {
  referralAttributions,
  referralLinks,
} from "@actnow/db/schema/referrals";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { protectedProcedure } from "../../index";
import {
  resolvePlanFromPriceKey,
  STRIPE_PRICE_KEYS,
  stripePriceId,
} from "../../services/billing-sync";

const returnUrl = z.url().refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    (url.protocol === "https:" || url.protocol === "http:") &&
    !url.username &&
    !url.password &&
    url.origin === new URL(getAppBaseUrl()).origin
  );
}, "Billing redirects must use the application origin");

function isAccountTrialEligible(
  subscriptions: { provider: string }[],
  account: {
    subscriptionPlan: string;
    subscriptionStatus: string;
    subscriptionProvider: string | null;
  }
): boolean {
  // Manual grants do not count as a first paid subscription or trial.
  return (
    !subscriptions.some(
      (record) => record.provider !== SubscriptionProvider.MANUAL
    ) &&
    (account.subscriptionProvider === SubscriptionProvider.MANUAL ||
      (normalizeSubscriptionStatus(account.subscriptionStatus) ===
        SubscriptionStatus.FREE &&
        normalizeSubscriptionPlan(account.subscriptionPlan) ===
          SubscriptionPlan.FREE))
  );
}

/**
 * Unified Web (Stripe) + Mobile (RevenueCat Apple/Google) Billing Router.
 * Shares one entitlement view across web and mobile via D1 `billing_subscription`.
 */
export const billingRouter = {
  getEntitlement: protectedProcedure.handler(async ({ context }) => {
    const userId = context.session.user.id;

    const [dbUser] = await context.db
      .select({
        subscriptionPlan: user.subscriptionPlan,
        subscriptionStatus: user.subscriptionStatus,
        subscriptionCycle: user.subscriptionCycle,
        subscriptionCurrentPeriodEnd: user.subscriptionCurrentPeriodEnd,
        subscriptionProvider: user.subscriptionProvider,
        stripeCustomerId: user.stripeCustomerId,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);

    if (!dbUser) throw new ORPCError("NOT_FOUND");
    const records = await context.db
      .select()
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.userId, userId))
      .orderBy(desc(billingSubscriptions.updatedAt));

    // A manual grant may expire between events, exposing a lower active plan.
    // Use the stored user snapshot only for accounts without billing history.
    const snapshot = getSnapshotFromBillingSubscriptions(
      records.length
        ? records
        : [
            {
              plan: dbUser.subscriptionPlan,
              status: dbUser.subscriptionStatus,
              provider: dbUser.subscriptionProvider,
              cycle: dbUser.subscriptionCycle,
              currentPeriodEnd: dbUser.subscriptionCurrentPeriodEnd,
            },
          ]
    );
    const plan = normalizeSubscriptionPlan(snapshot.plan);
    return {
      ...snapshot,
      plan,
      provider: snapshot.provider ?? null,
      hasStripeCustomer:
        Boolean(dbUser.stripeCustomerId) ||
        records.some(
          (record) =>
            record.provider === SubscriptionProvider.STRIPE &&
            record.externalCustomerId
        ),
      eligibleForTrial: isAccountTrialEligible(records, dbUser),
      features: SUBSCRIPTION_PLAN_FEATURES[plan],
      subscriptions: records.slice(0, 10),
    };
  }),

  /**
   * Creates a Stripe Checkout Session for Web.
   * Omits `payment_method_types` so Stripe's automatic/dynamic payment methods
   * (Cards, Brazil PIX, Japan JCB, Link, etc.) are enabled automatically.
   */
  createStripeCheckout: protectedProcedure
    .input(
      z.object({
        priceKey: z.enum(STRIPE_PRICE_KEYS),
        successUrl: returnUrl,
        cancelUrl: returnUrl,
        withTrial: z.boolean().optional().default(false),
      })
    )
    .handler(async ({ input, context }) => {
      const secretKey = getEnvValue("STRIPE_SECRET_KEY");
      if (!secretKey) {
        throw new ORPCError("SERVICE_UNAVAILABLE", {
          message: "STRIPE_SECRET_KEY is not configured",
        });
      }

      const priceId = stripePriceId(input.priceKey);
      if (!priceId) {
        throw new ORPCError("SERVICE_UNAVAILABLE", {
          message: `Stripe price ID not configured for ${input.priceKey}`,
        });
      }

      const userId = context.session.user.id;
      const [dbUser] = await context.db
        .select({
          email: user.email,
          stripeCustomerId: user.stripeCustomerId,
          subscriptionProvider: user.subscriptionProvider,
          subscriptionPlan: user.subscriptionPlan,
          subscriptionStatus: user.subscriptionStatus,
        })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1);

      if (!dbUser) throw new ORPCError("NOT_FOUND");
      const existingSubs = await context.db
        .select({
          provider: billingSubscriptions.provider,
          status: billingSubscriptions.status,
        })
        .from(billingSubscriptions)
        .where(eq(billingSubscriptions.userId, userId));

      const hasActiveStripeSubscription =
        (dbUser.subscriptionProvider === SubscriptionProvider.STRIPE &&
          isSubscriptionEntitled(dbUser.subscriptionStatus)) ||
        existingSubs.some(
          (sub) =>
            sub.provider === SubscriptionProvider.STRIPE &&
            isSubscriptionEntitled(sub.status)
        );

      if (hasActiveStripeSubscription) {
        throw new ORPCError("CONFLICT", {
          message:
            "You already have an active Stripe subscription. Please switch or manage your plan in the Billing Portal.",
        });
      }

      const resolved = resolvePlanFromPriceKey(input.priceKey);
      const eligibleForTrial = isAccountTrialEligible(existingSubs, dbUser);
      const applyTrial = Boolean(
        input.withTrial &&
        eligibleForTrial &&
        isTrialEligiblePlan(resolved?.plan)
      );

      const [referralAttribution] = await context.db
        .select({ code: referralLinks.code })
        .from(referralAttributions)
        .innerJoin(
          referralLinks,
          eq(referralAttributions.linkId, referralLinks.id)
        )
        .where(eq(referralAttributions.userId, userId))
        .limit(1);

      const body = new URLSearchParams({
        mode: "subscription",
        "line_items[0][price]": priceId,
        "line_items[0][quantity]": "1",
        allow_promotion_codes: "true",
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        client_reference_id: userId,
        "metadata[userId]": userId,
        "metadata[provider]": SubscriptionProvider.STRIPE,
        "metadata[priceKey]": input.priceKey,
        "metadata[withTrial]": String(applyTrial),
        "subscription_data[metadata][userId]": userId,
        "subscription_data[metadata][priceKey]": input.priceKey,
      });

      if (referralAttribution?.code) {
        body.set("metadata[referralCode]", referralAttribution.code);
        body.set(
          "subscription_data[metadata][referralCode]",
          referralAttribution.code
        );
      }

      if (resolved) {
        body.set("metadata[plan]", resolved.plan);
        body.set("subscription_data[metadata][plan]", resolved.plan);
        if (resolved.cycle) {
          body.set("metadata[cycle]", resolved.cycle);
          body.set("subscription_data[metadata][cycle]", resolved.cycle);
        }
      }

      if (dbUser.stripeCustomerId) {
        body.set("customer", dbUser.stripeCustomerId);
      } else {
        body.set("customer_email", dbUser.email);
      }

      if (applyTrial) {
        body.set("subscription_data[trial_period_days]", "3");
      }

      const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      });

      if (!res.ok) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "Stripe checkout failed",
        });
      }

      const session = (await res.json()) as { id: string; url: string };
      return { sessionId: session.id, checkoutUrl: session.url };
    }),

  /**
   * Creates a Stripe Customer Billing Portal session for managing / canceling Web subscriptions.
   */
  createStripePortal: protectedProcedure
    .input(
      z.object({
        returnUrl,
      })
    )
    .handler(async ({ input, context }) => {
      const secretKey = getEnvValue("STRIPE_SECRET_KEY");
      if (!secretKey) {
        throw new ORPCError("SERVICE_UNAVAILABLE", {
          message: "STRIPE_SECRET_KEY is not configured",
        });
      }

      const userId = context.session.user.id;
      const [dbUser] = await context.db
        .select({ stripeCustomerId: user.stripeCustomerId })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1);

      let stripeCustomerId = dbUser?.stripeCustomerId ?? null;
      if (!stripeCustomerId) {
        const [stripeSub] = await context.db
          .select({
            externalCustomerId: billingSubscriptions.externalCustomerId,
          })
          .from(billingSubscriptions)
          .where(
            and(
              eq(billingSubscriptions.userId, userId),
              eq(billingSubscriptions.provider, SubscriptionProvider.STRIPE)
            )
          )
          .orderBy(desc(billingSubscriptions.updatedAt))
          .limit(1);
        stripeCustomerId = stripeSub?.externalCustomerId ?? null;
      }

      if (!stripeCustomerId) {
        throw new ORPCError("BAD_REQUEST", {
          message: "No Stripe billing customer found for this account.",
        });
      }

      const body = new URLSearchParams({
        customer: stripeCustomerId,
        return_url: input.returnUrl,
      });

      const res = await fetch(
        "https://api.stripe.com/v1/billing_portal/sessions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${secretKey}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body,
        }
      );

      if (!res.ok) {
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "Stripe billing portal failed",
        });
      }

      const portal = (await res.json()) as { url: string };
      return { portalUrl: portal.url };
    }),

  /**
   * Verifies a Stripe Checkout Session receipt for web conversion analytics.
   * Never trusts query params alone — validates ownership & completion with Stripe.
   */
  confirmCheckoutReceipt: protectedProcedure
    .input(
      z.object({
        sessionId: z
          .string()
          .trim()
          .max(200)
          .regex(/^cs_[a-zA-Z0-9_]+$/),
      })
    )
    .handler(async ({ input, context }) => {
      const secretKey = getEnvValue("STRIPE_SECRET_KEY");
      if (!secretKey) {
        return { status: "unavailable" as const };
      }

      const userId = context.session.user.id;
      const res = await fetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(input.sessionId)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${secretKey}`,
          },
        }
      );

      if (!res.ok) {
        return { status: "unavailable" as const };
      }

      const session = (await res.json()) as {
        id?: string;
        status?: string | null;
        payment_status?: string | null;
        amount_total?: number | null;
        currency?: string | null;
        client_reference_id?: string | null;
        metadata?: Record<string, string | undefined>;
      };

      const meta = session.metadata ?? {};
      const ownerId =
        meta.userId ?? meta.user_id ?? session.client_reference_id;
      if (session.id !== input.sessionId || ownerId !== userId) {
        return { status: "unavailable" as const };
      }

      if (session.status === "open") {
        return { status: "pending" as const };
      }

      const isPaid =
        session.payment_status === "paid" ||
        session.payment_status === "no_payment_required";
      if (session.status !== "complete" || !isPaid) {
        return { status: "unavailable" as const };
      }

      const resolved = resolvePlanFromPriceKey(meta.priceKey);
      const plan =
        resolved?.plan ?? normalizeSubscriptionPlan(meta.plan ?? "PRO");
      const cycle = resolved?.cycle ?? meta.cycle ?? "monthly";
      const currency = (session.currency ?? "usd").toUpperCase();
      const value =
        typeof session.amount_total === "number" &&
        Number.isFinite(session.amount_total)
          ? Math.round(session.amount_total) / 100
          : 0;
      const isTrial =
        session.payment_status === "no_payment_required" ||
        meta.withTrial === "true";

      return {
        status: "confirmed" as const,
        transactionId: session.id,
        currency,
        value,
        plan,
        cycle,
        isTrial,
      };
    }),
};
