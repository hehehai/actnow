import { isRunningInExpoGo } from "expo";
import { NativeModules, Platform } from "react-native";
import { createPurchases, storeConfig } from "./purchases-core";

export {
  purchaseError,
  waitForEntitlement,
  type Offer,
} from "./purchases-core";

let store: ReturnType<typeof createPurchases> | undefined;

export async function openPurchases(userId: string) {
  const config = storeConfig(
    Platform.OS,
    isRunningInExpoGo(),
    !!NativeModules.RNPurchases && !NativeModules.RorkSandbox,
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
      : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY
  );
  if (typeof config === "string") return config;

  try {
    if (!store) {
      const { default: sdk } =
        require("react-native-purchases") as typeof import("react-native-purchases");
      store = createPurchases(sdk, config.apiKey);
    }
    const account = store.forUser(userId);
    const offers = await account.offers().catch(() => []);
    return { offers, restore: account.restore };
  } catch {
    return "native";
  }
}

export async function resetPurchases() {
  // Logout must also work offline. The next operation always verifies the
  // actual native identity, even if the store failed to log out.
  await store?.reset().catch(() => {});
}
