import { SubscriptionCycle, SubscriptionPlan } from "./subscription";

// Shared by the mobile offering picker and the server's RevenueCat webhook.
export function mapRevenueCatPlan(
  productId?: string | null,
  entitlementIds?: string[] | null,
  entitlementId?: string | null
) {
  const tokens = [
    productId ?? "",
    entitlementId ?? "",
    ...(entitlementIds ?? []),
  ]
    .join(" ")
    .toLowerCase();

  if (
    tokens.includes("pro_plus") ||
    tokens.includes("pro+") ||
    tokens.includes("unlimited")
  ) {
    return SubscriptionPlan.PRO_PLUS;
  }
  return /(?:^|[^a-z])pro(?:$|[^a-z])/.test(tokens)
    ? SubscriptionPlan.PRO
    : null;
}

export function mapRevenueCatCycle(productId?: string | null) {
  const lower = (productId ?? "").toLowerCase();
  if (lower.includes("week")) return SubscriptionCycle.WEEKLY;
  if (lower.includes("year") || lower.includes("annual")) {
    return SubscriptionCycle.YEARLY;
  }
  if (lower.includes("month")) return SubscriptionCycle.MONTHLY;
  return null;
}
