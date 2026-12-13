import { site } from "@actnow/common";
import { getEnvValue, isDevelopment } from "@actnow/common/runtime-env";

export function getTrustedOrigins() {
  return getEnvValue("CORS_ORIGIN")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

export function getAppBaseUrl() {
  return (
    getEnvValue("BETTER_AUTH_URL").trim().replace(/\/+$/, "") ||
    getTrustedOrigins()[0] ||
    (isDevelopment() ? "http://localhost:3002" : site.url)
  );
}

// Keep the native redirect scheme separate from HTTP application origins.
export function getMobileOrigin() {
  const scheme = getEnvValue("MOBILE_APP_SCHEME").trim() || "actnow";
  if (
    !/^[a-z][a-z0-9+.-]*$/u.test(scheme) ||
    /^(https?|exp|file|javascript|data)$/u.test(scheme)
  ) {
    throw new Error("MOBILE_APP_SCHEME must be a custom app scheme");
  }
  return `${scheme}://`;
}
