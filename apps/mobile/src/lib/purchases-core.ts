import { mapRevenueCatPlan } from "@actnow/common/store-products";
import type Purchases from "react-native-purchases";
import type { PurchasesPackage } from "react-native-purchases";

type Store = Pick<
  typeof Purchases,
  | "isConfigured"
  | "configure"
  | "getAppUserID"
  | "logIn"
  | "isAnonymous"
  | "logOut"
  | "getOfferings"
  | "purchasePackage"
  | "restorePurchases"
>;

// RevenueCat's browser and test modes cannot produce a supported store webhook.
export function storeConfig(
  platform: string,
  expoGo: boolean,
  native: boolean,
  key?: string
) {
  if (expoGo) return "expoGo";
  if (!native || (platform !== "ios" && platform !== "android"))
    return "native";
  const apiKey = key?.trim();
  if (!apiKey?.startsWith(platform === "ios" ? "appl_" : "goog_")) return "key";
  return { apiKey };
}

export type Offer = {
  id: string;
  plan: "PRO" | "PRO_PLUS";
  cycle: "weekly" | "monthly" | "yearly";
  price: string;
  purchase: () => Promise<void>;
};

// Offerings don't include RevenueCat entitlement IDs. Only sell products
// recognizable by the webhook from product_id alone, at the store's cadence.
function describe(pkg: PurchasesPackage): Omit<Offer, "purchase"> | null {
  const { product } = pkg;
  const plan = mapRevenueCatPlan(product.identifier);
  const period = product.subscriptionPeriod;
  const cycle =
    period === "P1W" || period === "P7D"
      ? "weekly"
      : period === "P1M"
        ? "monthly"
        : period === "P1Y" || period === "P12M"
          ? "yearly"
          : null;
  if (
    !plan ||
    !cycle ||
    !product.priceString?.trim() ||
    product.productCategory === "NON_SUBSCRIPTION" ||
    product.productType === "NON_RENEWABLE_SUBSCRIPTION" ||
    product.productType === "PREPAID_SUBSCRIPTION" ||
    product.installmentsInfo ||
    product.defaultOption?.installmentsInfo ||
    product.defaultOption?.isPrepaid
  )
    return null;
  return { id: pkg.identifier, plan, cycle, price: product.priceString };
}

export function createPurchases(sdk: Store, apiKey: string) {
  // RevenueCat has one process-wide identity. Never change it in the middle
  // of checkout; invalidate stale offers immediately, even if logout queues.
  let queue = Promise.resolve();
  let account: { id: string } | null = null;
  function enqueue<T>(operation: () => Promise<T>) {
    const result = queue.then(operation);
    queue = result.then(
      () => {},
      () => {}
    );
    return result;
  }

  function forUser(id: string) {
    if (!id || id !== id.trim() || id.startsWith("$RCAnonymousID:"))
      throw new Error("Sign in required");
    if (account?.id !== id) account = { id };
    const owner = account;
    function checkOwner() {
      if (account !== owner) throw new Error("Account changed");
    }

    function run<T>(action: () => Promise<T>) {
      return enqueue(async () => {
        checkOwner();
        if (!(await sdk.isConfigured())) {
          sdk.configure({ apiKey, appUserID: id });
        } else if ((await sdk.getAppUserID()) !== id) {
          await sdk.logIn(id);
        }
        if ((await sdk.getAppUserID()) !== id)
          throw new Error("Store account mismatch");
        checkOwner();
        const result = await action();
        checkOwner();
        return result;
      });
    }

    return {
      offers: () =>
        run(async () => {
          const { current } = await sdk.getOfferings();
          const offers: Offer[] = [];
          for (const pkg of current?.availablePackages ?? []) {
            const details = describe(pkg);
            if (details)
              offers.push({
                ...details,
                purchase: () =>
                  run(async () => {
                    await sdk.purchasePackage(pkg);
                  }),
              });
          }
          return offers;
        }),
      restore: () =>
        run(async () => {
          const info = await sdk.restorePurchases();
          // A hint for whether to wait for a webhook, never a grant of access.
          return info.activeSubscriptions.length > 0;
        }),
    };
  }

  function reset() {
    account = null;
    return enqueue(async () => {
      if ((await sdk.isConfigured()) && !(await sdk.isAnonymous()))
        await sdk.logOut();
    });
  }
  return { forUser, reset };
}

export function purchaseError(error: unknown) {
  const e = error as { code?: string; userCancelled?: boolean } | null;
  // RevenueCat PURCHASES_ERROR_CODE (without loading the native module).
  if (e?.userCancelled || e?.code === "1") return "cancelled";
  if (e?.code === "20" || e?.code === "6") return "pending";
  if (e?.code === "7" || e?.code === "13" || e?.code === "40")
    return "otherAccount";
  return "failed";
}

// A purchase can finish before the webhook reaches app.billing.getEntitlement.
// Don't retry checkout, and never treat a local receipt as an entitlement.
export async function waitForEntitlement(
  refresh: () => Promise<{ plan: string } | null>,
  current: () => boolean,
  delays = [0, 1000, 2000, 4000]
) {
  for (const delay of delays) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (!current()) return false;
    const entitlement = await refresh().catch(() => null);
    if (!current()) return false;
    if (entitlement?.plan === "PRO" || entitlement?.plan === "PRO_PLUS")
      return true;
  }
  return false;
}
