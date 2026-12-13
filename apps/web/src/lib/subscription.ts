import {
  getEffectiveSubscriptionPlan,
  normalizeSubscriptionPlan,
  normalizeSubscriptionStatus,
  SUBSCRIPTION_PLAN_FEATURES,
  SubscriptionCycle,
  SubscriptionPlan,
  type SubscriptionPlanType,
  SubscriptionProvider,
} from "@actnow/common";

export type SubscriptionSnapshot = {
  provider?: string | null;
  plan?: string | null;
  status?: string | null;
  cycle?: string | null;
  periodEnd?: string | Date | null;
  updatedAt?: string | Date | null;
};

export const BILLING_CYCLE_OPTIONS = [
  { id: SubscriptionCycle.WEEKLY, label: "Weekly" },
  { id: SubscriptionCycle.MONTHLY, label: "Monthly" },
  { id: SubscriptionCycle.YEARLY, label: "Yearly" },
] as const;

export type BillingCycleId = (typeof BILLING_CYCLE_OPTIONS)[number]["id"];

export const PLAN_DESCRIPTIONS = {
  [SubscriptionPlan.FREE]: "Start sharing public posts.",
  [SubscriptionPlan.PRO]: "Keep drafts private and publish more often.",
  [SubscriptionPlan.PRO_PLUS]: "Manage a larger library of posts.",
} satisfies Record<SubscriptionPlanType, string>;

export function getPlanBenefits(plan: SubscriptionPlanType) {
  const { maxPosts, canPrivate } = SUBSCRIPTION_PLAN_FEATURES[plan];
  return [
    `Up to ${maxPosts.toLocaleString("en-US")} posts`,
    canPrivate ? "Public and private posts" : "Public posts only",
  ];
}

export function getProviderLabel(provider?: string | null) {
  switch (provider) {
    case SubscriptionProvider.STRIPE:
      return "Stripe";
    case SubscriptionProvider.APPLE:
      return "App Store";
    case SubscriptionProvider.GOOGLE:
      return "Google Play";
    case SubscriptionProvider.MANUAL:
      return "Manual grant";
    default:
      return "—";
  }
}

const STATUS_LABELS: Record<string, string> = {
  FREE: "Free",
  ACTIVE: "Active",
  TRIALING: "Trialing",
  PAST_DUE: "Past Due",
  CANCELED: "Canceled",
};

export function getPlanLabel(plan?: string | null): string {
  return SUBSCRIPTION_PLAN_FEATURES[normalizeSubscriptionPlan(plan)].label;
}

export function getSubscriptionStatusLabel(status?: string | null): string {
  const normalizedStatus = normalizeSubscriptionStatus(status);
  return STATUS_LABELS[normalizedStatus] ?? normalizedStatus;
}

export function getSubscriptionStatusVariant(
  status?: string | null
): "default" | "secondary" | "destructive" | "outline" {
  const normalizedStatus = normalizeSubscriptionStatus(status);
  if (normalizedStatus === "ACTIVE") return "default";
  if (normalizedStatus === "TRIALING") return "secondary";
  if (normalizedStatus === "PAST_DUE") return "destructive";
  if (normalizedStatus === "CANCELED") return "outline";
  return "secondary";
}

export function getBillingCycleLabel(cycle?: string | null): string {
  if (cycle === SubscriptionCycle.WEEKLY) return "Weekly";
  if (cycle === SubscriptionCycle.MONTHLY) return "Monthly";
  if (cycle === SubscriptionCycle.YEARLY) return "Yearly";
  if (cycle === SubscriptionCycle.LIFETIME) return "Lifetime";
  if (cycle === SubscriptionCycle.MANUAL) return "Manual";
  return "—";
}

export type StripePriceKey =
  | "pro_weekly"
  | "pro_monthly"
  | "pro_yearly"
  | "pro_plus_monthly"
  | "pro_plus_yearly";

export function getStripePriceKey(
  plan: SubscriptionPlanType,
  cycle: BillingCycleId
): StripePriceKey | null {
  if (plan === SubscriptionPlan.PRO) {
    if (cycle === SubscriptionCycle.WEEKLY) return "pro_weekly";
    if (cycle === SubscriptionCycle.YEARLY) return "pro_yearly";
    return "pro_monthly";
  }
  if (plan === SubscriptionPlan.PRO_PLUS) {
    if (cycle === SubscriptionCycle.YEARLY) return "pro_plus_yearly";
    return "pro_plus_monthly";
  }
  return null;
}

export function getEffectivePlan(snapshot?: SubscriptionSnapshot | null) {
  return getEffectiveSubscriptionPlan({
    plan: snapshot?.plan,
    status: snapshot?.status,
    provider: snapshot?.provider,
    currentPeriodEnd: snapshot?.periodEnd,
  });
}
