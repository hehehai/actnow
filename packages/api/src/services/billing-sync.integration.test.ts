import assert from "node:assert/strict";
import { it, type TestContext } from "node:test";
import { runWithRuntimeEnv } from "@actnow/common/runtime-env";
import { eventLogs } from "@actnow/db/schema/events";
import { user } from "@actnow/db/schema/auth";
import {
  billingPayments,
  billingSubscriptions,
} from "@actnow/db/schema/billing";
import {
  referralAttributions,
  referralLinks,
} from "@actnow/db/schema/referrals";
import { createTestDatabase } from "@actnow/db/testing";
import { call } from "@orpc/server";
import type { Context } from "../context";
import { billingRouter } from "../routers/app/billing";
import {
  handleRevenueCatWebhookEvent,
  handleStripeWebhookEvent,
  revenueCatWebhookSchema,
  stripeWebhookSchema,
} from "./billing-sync";

async function setup(t: TestContext) {
  const { db, dispose } = await createTestDatabase();
  t.after(dispose);
  const account = { id: "alice", name: "Alice", email: "alice@example.com" };
  await db.insert(user).values(account);
  const context = { db, session: { user: account } } as Context;
  return { db, context };
}

async function seedAttribution({ db }: Pick<Context, "db">) {
  await db.insert(referralLinks).values({
    id: "partner",
    code: "partner",
    partnerName: "Partner",
    commissionRateBps: 1500,
  });
  await db.insert(referralAttributions).values({
    id: "attribution",
    code: "partner",
    linkId: "partner",
    userId: "alice",
  });
}

it("credits a paid subscription invoice once across concurrent deliveries", async (t) => {
  const { db } = await setup(t);
  await seedAttribution({ db });
  const invoice = stripeWebhookSchema.parse({
    type: "invoice.paid",
    livemode: true,
    id: "evt_1",
    created: 100,
    data: {
      object: {
        id: "in_1",
        customer: "cus_1",
        amount_paid: 1499,
        currency: "usd",
        parent: {
          subscription_details: {
            subscription: "sub_1",
            metadata: { userId: "alice" },
          },
        },
      },
    },
  });
  const sandboxResult = await runWithRuntimeEnv(
    { ACTNOW_RUNTIME_ENV: "production" },
    () => handleStripeWebhookEvent(db, { ...invoice, livemode: false })
  );
  assert.equal(sandboxResult.handled, false);
  assert.equal((await db.select().from(billingPayments)).length, 0);
  await Promise.all([
    handleStripeWebhookEvent(db, invoice),
    handleStripeWebhookEvent(db, { ...invoice, id: "evt_2" }),
  ]);
  const [row] = await db.select().from(referralAttributions);
  assert.equal(row?.totalRevenueCents, 1499);
  assert.equal(row?.commissionCents, 225);
  assert.ok(row?.convertedAt);
  assert.equal((await db.select().from(billingPayments)).length, 1);
});

it("uses live prices, ignores unknown prices and stale deliveries, and reconciles across providers", async (t) => {
  const { db, context } = await setup(t);
  const entitlement = () =>
    call(billingRouter.getEntitlement, undefined, { context });
  const stripe = stripeWebhookSchema.parse({
    type: "customer.subscription.created",
    id: "evt_1",
    created: 100,
    data: {
      object: {
        id: "sub_1",
        customer: "cus_1",
        status: "active",
        metadata: { userId: "alice", priceKey: "pro_monthly" },
        items: {
          data: [
            { price: { id: "price_plus" }, current_period_end: 2_000_000_000 },
          ],
        },
      },
    },
  });
  await runWithRuntimeEnv({}, () => handleStripeWebhookEvent(db, stripe));
  assert.equal((await entitlement()).plan, "FREE");
  await runWithRuntimeEnv(
    { STRIPE_PRICE_PRO_PLUS_YEARLY: "price_plus" },
    async () => {
      await handleStripeWebhookEvent(db, stripe);
      assert.equal((await entitlement()).plan, "PRO_PLUS");
      const mobile = revenueCatWebhookSchema.parse({
        event: {
          type: "INITIAL_PURCHASE",
          id: "rc_1",
          app_user_id: "alice",
          original_transaction_id: "tx_1",
          event_timestamp_ms: 100000,
          product_id: "pro_monthly",
          store: "APP_STORE",
          expiration_at_ms: 2_000_000_000_000,
        },
      });
      await handleRevenueCatWebhookEvent(db, mobile);
      assert.equal((await entitlement()).provider, "stripe");
      await handleStripeWebhookEvent(db, {
        ...stripe,
        type: "customer.subscription.deleted",
        id: "evt_2",
        created: 101,
      });
      await handleStripeWebhookEvent(db, stripe);
      const reconciled = await entitlement();
      assert.equal(reconciled.provider, "apple");
      assert.equal(reconciled.plan, "PRO");
      assert.equal(reconciled.eligibleForTrial, false);
      await handleRevenueCatWebhookEvent(db, {
        event: {
          ...mobile.event,
          type: "EXPIRATION",
          id: "rc_2",
          event_timestamp_ms: 200000,
        },
      });
      await handleRevenueCatWebhookEvent(db, mobile);
      const [account] = await db.select().from(user);
      assert.equal(account?.subscriptionPlan, "FREE");
      assert.equal((await db.select().from(billingSubscriptions)).length, 2);
      const logs = await db.select().from(eventLogs);
      assert.equal(logs.length, 4); // Replayed events must not duplicate the audit trail.
      assert.ok(
        logs.every(
          (log) =>
            log.eventType === "SUBSCRIPTION_UPDATED" && log.userId === "alice"
        )
      );
    }
  );
});

it("checks redirect origins, attaches the attribution and protects trial eligibility", async (t) => {
  const { db, context } = await setup(t);
  await seedAttribution({ db });
  const origin = "https://app.example.com";
  const bodies: URLSearchParams[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      assert.ok(init.body instanceof URLSearchParams);
      bodies.push(init.body);
      return Response.json({
        id: "cs_1",
        url: "https://checkout.stripe.com/example",
      });
    }
  );
  await runWithRuntimeEnv(
    {
      STRIPE_SECRET_KEY: "test",
      STRIPE_PRICE_PRO_MONTHLY: "price_1",
      BETTER_AUTH_URL: origin,
    },
    async () => {
      const checkout = (cancelUrl: string) =>
        call(
          billingRouter.createStripeCheckout,
          {
            priceKey: "pro_monthly",
            withTrial: true,
            successUrl: `${origin}/success`,
            cancelUrl,
          },
          { context }
        );
      await assert.rejects(checkout("https://other.example.com"), {
        code: "BAD_REQUEST",
      });
      await checkout(origin);
      assert.equal(
        bodies[0]?.get("subscription_data[metadata][referralCode]"),
        "partner"
      );
      assert.equal(bodies[0]?.get("subscription_data[trial_period_days]"), "3");
      await db.insert(billingSubscriptions).values({
        id: "previous",
        userId: "alice",
        provider: "stripe",
        status: "CANCELED",
      });
      await checkout(origin);
      assert.equal(
        bodies[1]?.has("subscription_data[trial_period_days]"),
        false
      );
    }
  );
});
