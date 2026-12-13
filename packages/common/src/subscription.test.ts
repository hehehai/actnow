import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getEffectiveSubscriptionPlan,
  isManualSubscriptionExpired,
  isTrialEligiblePlan,
  normalizeSubscriptionCycle,
  SUBSCRIPTION_PLAN_FEATURES,
  SubscriptionCycle,
  SubscriptionPlan,
  SubscriptionProvider,
  SubscriptionStatus,
} from "./subscription";

describe("subscription policy", () => {
  it("keeps the post count and visibility features for each plan", () => {
    assert.deepEqual(SUBSCRIPTION_PLAN_FEATURES, {
      FREE: { label: "Free", maxPosts: 20, canPrivate: false },
      PRO: { label: "Pro", maxPosts: 3000, canPrivate: true },
      PRO_PLUS: { label: "Pro+", maxPosts: 10_000, canPrivate: true },
    });
  });

  it("restricts trial eligibility strictly to PRO plan", () => {
    assert.equal(isTrialEligiblePlan(SubscriptionPlan.PRO), true);
    assert.equal(isTrialEligiblePlan(SubscriptionPlan.FREE), false);
    assert.equal(isTrialEligiblePlan(SubscriptionPlan.PRO_PLUS), false);
    assert.equal(isTrialEligiblePlan(null), false);
    assert.equal(isTrialEligiblePlan("unknown"), false);
  });

  it("handles manual subscriptions and automatically falls back to FREE when expired", () => {
    const now = new Date("2026-12-12T12:00:00Z");
    const future = new Date("2027-01-11T12:00:00Z");
    const past = new Date("2026-12-11T12:00:00Z");

    assert.equal(
      normalizeSubscriptionCycle("manual"),
      SubscriptionCycle.MANUAL
    );
    assert.equal(
      normalizeSubscriptionCycle("lifetime"),
      SubscriptionCycle.LIFETIME
    );

    assert.equal(
      isManualSubscriptionExpired({
        provider: SubscriptionProvider.MANUAL,
        currentPeriodEnd: future,
        now,
      }),
      false
    );
    assert.equal(
      isManualSubscriptionExpired({
        provider: SubscriptionProvider.MANUAL,
        currentPeriodEnd: null,
        now,
      }),
      false
    );
    assert.equal(
      isManualSubscriptionExpired({
        provider: SubscriptionProvider.MANUAL,
        currentPeriodEnd: past,
        now,
      }),
      true
    );
    assert.equal(
      isManualSubscriptionExpired({
        provider: SubscriptionProvider.STRIPE,
        currentPeriodEnd: past,
        now,
      }),
      false
    );

    assert.equal(
      getEffectiveSubscriptionPlan({
        plan: SubscriptionPlan.PRO,
        status: SubscriptionStatus.ACTIVE,
        provider: SubscriptionProvider.MANUAL,
        currentPeriodEnd: future,
        now,
      }),
      SubscriptionPlan.PRO
    );
    assert.equal(
      getEffectiveSubscriptionPlan({
        plan: SubscriptionPlan.PRO_PLUS,
        status: SubscriptionStatus.ACTIVE,
        provider: SubscriptionProvider.MANUAL,
        currentPeriodEnd: past,
        now,
      }),
      SubscriptionPlan.FREE
    );
  });

  it("revokes access for inactive statuses regardless of stored plan", () => {
    for (const status of ["FREE", "PAST_DUE", "CANCELED", "unknown"]) {
      assert.equal(
        getEffectiveSubscriptionPlan({ plan: "PRO_PLUS", status }),
        "FREE"
      );
    }
    assert.equal(
      getEffectiveSubscriptionPlan({ plan: "PRO", status: "trialing" }),
      "PRO"
    );
  });
});
