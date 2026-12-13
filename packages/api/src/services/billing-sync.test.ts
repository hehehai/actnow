import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getSnapshotFromBillingSubscriptions } from "@actnow/auth/subscription-snapshot";
import {
  calculateReferralCommissionCents,
  constantTimeEqual,
  DEFAULT_REFERRAL_COMMISSION_RATE_BPS,
  resolvePlanFromPriceKey,
  resolveStripePriceId,
  revenueCatWebhookSchema,
  stripeWebhookSchema,
  verifyStripeSignature,
} from "./billing-sync";

async function signStripePayload(
  payload: string,
  secret: string,
  timestampSec: number
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(`${timestampSec}.${payload}`)
  );
  const hex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `t=${timestampSec},v1=${hex}`;
}

describe("verifyStripeSignature", () => {
  const secret = "whsec_test_actnow_secret_123456";
  const body = JSON.stringify({
    id: "evt_test_1",
    type: "checkout.session.completed",
    data: { object: { id: "cs_test_1" } },
  });

  it("accepts a valid fresh signature", async () => {
    const now = Math.floor(Date.now() / 1000);
    const header = await signStripePayload(body, secret, now);
    const ok = await verifyStripeSignature(body, header, secret);
    assert.equal(ok, true);
  });

  it("accepts rotated header with multiple v1 signatures", async () => {
    const now = Math.floor(Date.now() / 1000);
    const valid = await signStripePayload(body, secret, now);
    const rotated = `${valid},v1=${"0".repeat(64)}`;
    assert.equal(await verifyStripeSignature(body, rotated, secret), true);
  });

  it("rejects tampered body, wrong secret, or expired timestamp", async () => {
    const now = Math.floor(Date.now() / 1000);
    const header = await signStripePayload(body, secret, now);

    assert.equal(
      await verifyStripeSignature(`${body} `, header, secret),
      false
    );
    assert.equal(
      await verifyStripeSignature(body, header, "whsec_wrong_secret"),
      false
    );

    const expiredHeader = await signStripePayload(body, secret, now - 600);
    assert.equal(
      await verifyStripeSignature(body, expiredHeader, secret, 300),
      false
    );
  });
});

describe("billing helpers", () => {
  it("rejects malformed payloads and missing event timestamps", () => {
    assert.equal(
      stripeWebhookSchema.safeParse({
        id: "evt_1",
        type: "invoice.paid",
        data: { object: { id: "inv_1" } },
      }).success,
      false
    );
    assert.equal(
      revenueCatWebhookSchema.safeParse({
        event: { id: "rc_1", type: "RENEWAL" },
      }).success,
      false
    );
    assert.equal(
      revenueCatWebhookSchema.safeParse({ event: null }).success,
      false
    );
  });

  it("falls back from expired manual Pro+ to paid Pro and ranks lifetime grants first on ties", () => {
    const now = new Date("2026-12-12T00:00:00Z");
    const paid = {
      provider: "stripe",
      plan: "PRO",
      status: "ACTIVE",
      cycle: "month",
      currentPeriodEnd: "2027-01-01",
    };
    const grant = {
      provider: "manual",
      plan: "PRO_PLUS",
      status: "ACTIVE",
      cycle: "manual",
      currentPeriodEnd: now,
    };
    const fallback = getSnapshotFromBillingSubscriptions([grant, paid], now);
    assert.equal(fallback.plan, "PRO");
    assert.equal(fallback.cycle, "monthly");
    const lifetime = {
      ...grant,
      plan: "PRO",
      cycle: "lifetime",
      currentPeriodEnd: null,
    };
    assert.equal(
      getSnapshotFromBillingSubscriptions([paid, lifetime], now).provider,
      "manual"
    );
  });

  it("compares strings in constant time", () => {
    assert.equal(constantTimeEqual("abc123", "abc123"), true);
    assert.equal(constantTimeEqual("abc123", "abc124"), false);
    assert.equal(constantTimeEqual("abc", "abcd"), false);
  });

  it("maps price keys to plan & cycle", () => {
    assert.deepEqual(resolvePlanFromPriceKey("pro_weekly"), {
      plan: "PRO",
      cycle: "weekly",
    });
    assert.deepEqual(resolvePlanFromPriceKey("pro_monthly"), {
      plan: "PRO",
      cycle: "monthly",
    });
    assert.deepEqual(resolvePlanFromPriceKey("pro_yearly"), {
      plan: "PRO",
      cycle: "yearly",
    });
    assert.deepEqual(resolvePlanFromPriceKey("pro_plus_monthly"), {
      plan: "PRO_PLUS",
      cycle: "monthly",
    });
    assert.deepEqual(resolvePlanFromPriceKey("pro_plus_yearly"), {
      plan: "PRO_PLUS",
      cycle: "yearly",
    });
    assert.equal(resolvePlanFromPriceKey("unknown"), null);
  });

  it("resolves Stripe price IDs including Pro+ Monthly", () => {
    const prev = process.env.STRIPE_PRICE_PRO_PLUS_MONTHLY;
    process.env.STRIPE_PRICE_PRO_PLUS_MONTHLY = "price_test_pro_plus_monthly";
    try {
      assert.deepEqual(resolveStripePriceId("price_test_pro_plus_monthly"), {
        plan: "PRO_PLUS",
        cycle: "monthly",
      });
    } finally {
      if (prev === undefined) {
        delete process.env.STRIPE_PRICE_PRO_PLUS_MONTHLY;
      } else {
        process.env.STRIPE_PRICE_PRO_PLUS_MONTHLY = prev;
      }
    }
  });

  it("calculates referral affiliate commission accurately in cents", () => {
    assert.equal(DEFAULT_REFERRAL_COMMISSION_RATE_BPS, 2000);
    // Default 20% commission on $49.99 (4999 cents) -> 1000 cents ($10.00)
    assert.equal(calculateReferralCommissionCents(4999), 1000);
    // Default 20% commission on $14.99 (1499 cents) -> 300 cents ($3.00)
    assert.equal(calculateReferralCommissionCents(1499, undefined), 300);
    // Custom 30% (3000 bps) on $99.99 (9999 cents) -> 3000 cents ($30.00)
    assert.equal(calculateReferralCommissionCents(9999, 3000), 3000);
    // Custom 15% (1500 bps) on $6.99 (699 cents) -> 105 cents ($1.05)
    assert.equal(calculateReferralCommissionCents(699, 1500), 105);
    // 0% commission -> 0
    assert.equal(calculateReferralCommissionCents(4999, 0), 0);
    // Clamps rate above 100% (10000 bps)
    assert.equal(calculateReferralCommissionCents(1000, 15000), 1000);
    // Zero, negative, or non-finite amounts return 0
    assert.equal(calculateReferralCommissionCents(0, 2000), 0);
    assert.equal(calculateReferralCommissionCents(-500, 2000), 0);
    assert.equal(calculateReferralCommissionCents(Number.NaN, 2000), 0);
  });
});
