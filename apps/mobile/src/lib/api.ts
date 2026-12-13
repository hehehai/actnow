import type { AppRouterClient } from "@actnow/api/routers/index";
import { expoClient } from "@better-auth/expo/client";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { resolveApiOrigin } from "./config";

export const API_ORIGIN = resolveApiOrigin(
  process.env.EXPO_PUBLIC_API_URL,
  Platform.OS,
  __DEV__
);
const scheme = Constants.expoConfig?.scheme;
const appScheme = (Array.isArray(scheme) ? scheme[0] : scheme) || "actnow";
const userAgent = `ActnowMobile/${Constants.expoConfig?.version ?? "1"} (${Platform.OS})`;
export const auth = createAuthClient({
  baseURL: API_ORIGIN,
  fetchOptions: { headers: { "user-agent": userAgent }, timeout: 15000 },
  plugins: [
    emailOTPClient(),
    expoClient({
      scheme: appScheme,
      storage: SecureStore,
      storagePrefix: `${appScheme}_${API_ORIGIN}`.replace(/[^a-z0-9.-]/gi, "_"),
      disableCache: true,
    }),
  ],
});

// Only the generated router type crosses the workspace boundary, not Worker code.
export const api: AppRouterClient = createORPCClient(
  new RPCLink({
    url: `${API_ORIGIN}/api/rpc`,
    headers: async () => {
      const cookie = await auth.getCookie();
      return { "user-agent": userAgent, ...(cookie ? { cookie } : {}) };
    },
    fetch: (req, init) => fetch(req, { ...init, credentials: "omit" }),
  })
);
export type Entitlement = Awaited<
  ReturnType<typeof api.app.billing.getEntitlement>
>;
