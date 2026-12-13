import {
  isManualSubscriptionExpired,
  isSubscriptionEntitled,
  normalizeSubscriptionPlan,
  normalizeSubscriptionStatus,
  SubscriptionCycle,
  SubscriptionPlan,
  SubscriptionProvider,
  SubscriptionStatus,
} from "@actnow/common";

export type BillingSubscriptionLike = {
  provider?: string | null;
  plan?: string | null;
  status?: string | null;
  cycle?: string | null;
  currentPeriodEnd?: Date | string | null;
};

export type SubscriptionSnapshot = {
  plan: string;
  status: string;
  cycle: string | null;
  currentPeriodEnd: Date | null;
  provider?: string | null;
};

function getPlanRank(plan: string): number {
  if (plan === SubscriptionPlan.PRO_PLUS) return 2;
  if (plan === SubscriptionPlan.PRO) return 1;
  return 0;
}

export function normalizeBillingCycle(interval?: string | null): string | null {
  const lower = interval?.toLowerCase();
  if (lower === "week" || lower === SubscriptionCycle.WEEKLY) {
    return SubscriptionCycle.WEEKLY;
  }
  if (lower === "month" || lower === SubscriptionCycle.MONTHLY) {
    return SubscriptionCycle.MONTHLY;
  }
  if (lower === "year" || lower === SubscriptionCycle.YEARLY) {
    return SubscriptionCycle.YEARLY;
  }
  if (lower === SubscriptionCycle.MANUAL) {
    return SubscriptionCycle.MANUAL;
  }
  if (lower === SubscriptionCycle.LIFETIME) {
    return SubscriptionCycle.LIFETIME;
  }
  return null;
}

function toDateOrNull(value?: Date | string | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function periodEndRank(sub: BillingSubscriptionLike): number {
  const end = toDateOrNull(sub.currentPeriodEnd);
  if (!end) {
    return sub.provider?.toLowerCase() === SubscriptionProvider.MANUAL &&
      sub.cycle?.toLowerCase() === SubscriptionCycle.LIFETIME
      ? Number.POSITIVE_INFINITY
      : 0;
  }
  return end.getTime();
}

/**
 * Selects the highest-entitled active/trialing subscription across providers
 * (Stripe Web, Apple App Store, Google Play, Manual Admin Grant),
 * ignoring expired manual grants, or returns a FREE snapshot.
 */
export function getSnapshotFromBillingSubscriptions(
  subscriptions: BillingSubscriptionLike[],
  now = new Date()
): SubscriptionSnapshot {
  const entitled = subscriptions.filter(
    (sub) =>
      isSubscriptionEntitled(sub.status) &&
      !isManualSubscriptionExpired({
        provider: sub.provider,
        currentPeriodEnd: sub.currentPeriodEnd,
        now,
      })
  );

  let selected = entitled[0];
  if (!selected) {
    const latestNatural = subscriptions.find(
      (sub) => sub.provider?.toLowerCase() !== SubscriptionProvider.MANUAL
    );
    if (!latestNatural) {
      return {
        plan: SubscriptionPlan.FREE,
        status: SubscriptionStatus.FREE,
        cycle: null,
        currentPeriodEnd: null,
        provider: null,
      };
    }
    return {
      plan: SubscriptionPlan.FREE,
      status: normalizeSubscriptionStatus(latestNatural.status),
      cycle: normalizeBillingCycle(latestNatural.cycle),
      currentPeriodEnd: toDateOrNull(latestNatural.currentPeriodEnd),
      provider: latestNatural.provider ?? null,
    };
  }

  let selectedPlan = normalizeSubscriptionPlan(selected.plan);

  for (const subscription of entitled.slice(1)) {
    const plan = normalizeSubscriptionPlan(subscription.plan);
    const rankDiff = getPlanRank(plan) - getPlanRank(selectedPlan);
    if (
      rankDiff > 0 ||
      (rankDiff === 0 && periodEndRank(subscription) > periodEndRank(selected))
    ) {
      selected = subscription;
      selectedPlan = plan;
    }
  }

  return {
    plan: selectedPlan,
    status: normalizeSubscriptionStatus(selected.status),
    cycle: normalizeBillingCycle(selected.cycle),
    currentPeriodEnd: toDateOrNull(selected.currentPeriodEnd),
    provider: selected.provider ?? null,
  };
}
