export const SubscriptionPlan = {
  FREE: "FREE",
  PRO: "PRO",
  PRO_PLUS: "PRO_PLUS",
} as const;

export type SubscriptionPlanType =
  (typeof SubscriptionPlan)[keyof typeof SubscriptionPlan];

export const SubscriptionCycle = {
  WEEKLY: "weekly",
  MONTHLY: "monthly",
  YEARLY: "yearly",
  MANUAL: "manual",
  LIFETIME: "lifetime",
} as const;

export type SubscriptionCycleType =
  (typeof SubscriptionCycle)[keyof typeof SubscriptionCycle];

export const SubscriptionProvider = {
  STRIPE: "stripe",
  APPLE: "apple",
  GOOGLE: "google",
  MANUAL: "manual",
} as const;

export type SubscriptionProviderType =
  (typeof SubscriptionProvider)[keyof typeof SubscriptionProvider];

export const SubscriptionStatus = {
  FREE: "FREE",
  ACTIVE: "ACTIVE",
  TRIALING: "TRIALING",
  PAST_DUE: "PAST_DUE",
  CANCELED: "CANCELED",
} as const;

export type SubscriptionStatusType =
  (typeof SubscriptionStatus)[keyof typeof SubscriptionStatus];

export const SUBSCRIPTION_PLAN_FEATURES: Record<
  SubscriptionPlanType,
  {
    label: string;
    maxPosts: number;
    canPrivate: boolean;
  }
> = {
  [SubscriptionPlan.FREE]: {
    label: "Free",
    maxPosts: 20,
    canPrivate: false,
  },
  [SubscriptionPlan.PRO]: {
    label: "Pro",
    maxPosts: 3000,
    canPrivate: true,
  },
  [SubscriptionPlan.PRO_PLUS]: {
    label: "Pro+",
    maxPosts: 10_000,
    canPrivate: true,
  },
};

export function normalizeSubscriptionPlan(
  plan?: string | null
): SubscriptionPlanType {
  if (plan === SubscriptionPlan.PRO || plan === SubscriptionPlan.PRO_PLUS) {
    return plan;
  }
  return SubscriptionPlan.FREE;
}

export function normalizeSubscriptionCycle(
  cycle?: string | null
): SubscriptionCycleType | null {
  const lower = cycle?.toLowerCase();
  if (lower === SubscriptionCycle.WEEKLY) return SubscriptionCycle.WEEKLY;
  if (lower === SubscriptionCycle.MONTHLY) return SubscriptionCycle.MONTHLY;
  if (lower === SubscriptionCycle.YEARLY) return SubscriptionCycle.YEARLY;
  if (lower === SubscriptionCycle.MANUAL) return SubscriptionCycle.MANUAL;
  if (lower === SubscriptionCycle.LIFETIME) return SubscriptionCycle.LIFETIME;
  return null;
}

export function normalizeSubscriptionStatus(
  status?: string | null
): SubscriptionStatusType {
  const upper = status?.toUpperCase();
  if (!upper) return SubscriptionStatus.FREE;
  if (upper === SubscriptionStatus.ACTIVE) return SubscriptionStatus.ACTIVE;
  if (upper === SubscriptionStatus.TRIALING) return SubscriptionStatus.TRIALING;
  if (upper === SubscriptionStatus.PAST_DUE) return SubscriptionStatus.PAST_DUE;
  if (upper === SubscriptionStatus.CANCELED) return SubscriptionStatus.CANCELED;
  return SubscriptionStatus.FREE;
}

export function isSubscriptionEntitled(status?: string | null): boolean {
  const normalizedStatus = normalizeSubscriptionStatus(status);
  return (
    normalizedStatus === SubscriptionStatus.ACTIVE ||
    normalizedStatus === SubscriptionStatus.TRIALING
  );
}

function toPeriodEndDate(value?: Date | string | null): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isManualSubscriptionExpired(input: {
  provider?: string | null;
  currentPeriodEnd?: Date | string | null;
  now?: Date;
}): boolean {
  if (input.provider?.toLowerCase() !== SubscriptionProvider.MANUAL) {
    return false;
  }
  const periodEnd = toPeriodEndDate(input.currentPeriodEnd);
  if (!periodEnd) {
    // Lifetime manual grant has null currentPeriodEnd and never expires.
    return false;
  }
  const now = input.now ?? new Date();
  return periodEnd.getTime() <= now.getTime();
}

export function getEffectiveSubscriptionPlan(input: {
  plan?: string | null;
  status?: string | null;
  provider?: string | null;
  currentPeriodEnd?: Date | string | null;
  now?: Date;
}): SubscriptionPlanType {
  if (!isSubscriptionEntitled(input.status)) {
    return SubscriptionPlan.FREE;
  }
  if (
    isManualSubscriptionExpired({
      provider: input.provider,
      currentPeriodEnd: input.currentPeriodEnd,
      now: input.now,
    })
  ) {
    return SubscriptionPlan.FREE;
  }
  return normalizeSubscriptionPlan(input.plan);
}

export function isTrialEligiblePlan(plan?: string | null): boolean {
  return normalizeSubscriptionPlan(plan) === SubscriptionPlan.PRO;
}
