export const USER_SOURCE_TYPES = [
  "mobile",
  "desktop",
  "tablet",
  "ios-app",
  "android-app",
  "unknown",
] as const;

export type UserSourceType = (typeof USER_SOURCE_TYPES)[number];

export type UserSourcePlatform = "ios" | "android" | "web" | "unknown";

/**
 * Infers the device/channel used for a session from its user agent.
 * Recognizes Actnow native app markers (iOS / Android / Expo / React Native /
 * CFNetwork / OkHttp) as well as standard mobile, tablet, and desktop browsers.
 */
export function getUserSourceFromUserAgent(
  userAgent: string | null | undefined
): UserSourceType {
  const normalized = userAgent?.trim().toLowerCase() ?? "";
  if (!normalized) return "unknown";

  const isActnowApp = /actnow(?:mobile|app|\/)/i.test(normalized);
  const isNativeAndroid =
    /(?:okhttp|reactnative|react-native|expo|dalvik)/i.test(normalized);
  const isNativeApple = /(?:cfnetwork|darwin)/i.test(normalized);
  const isExpoIos =
    /expo/i.test(normalized) && /(?:ios|iphone|ipad|darwin)/i.test(normalized);

  if ((isActnowApp || isNativeAndroid) && /android/i.test(normalized)) {
    return "android-app";
  }
  if (
    isExpoIos ||
    ((isActnowApp || isNativeApple) &&
      /(?:ios|iphone|ipad|darwin|cfnetwork)/i.test(normalized))
  ) {
    return "ios-app";
  }

  if (/(?:ipad|tablet|playbook|silk)/i.test(normalized)) {
    return "tablet";
  }
  if (
    /(?:windows phone|iphone|ipod|android.*mobile|mobile)/i.test(normalized)
  ) {
    return "mobile";
  }
  if (/android/i.test(normalized)) {
    return "tablet";
  }
  if (
    /(?:mozilla|chrome|safari|firefox|edge|edg\/|opera|opr\/|windows nt|macintosh|x11|linux)/i.test(
      normalized
    )
  ) {
    return "desktop";
  }

  return "unknown";
}

export function getUserSourcePlatform(
  source: UserSourceType
): UserSourcePlatform {
  switch (source) {
    case "ios-app":
      return "ios";
    case "android-app":
      return "android";
    case "desktop":
    case "mobile":
    case "tablet":
      return "web";
    default:
      return "unknown";
  }
}

export function getUserSourceLabel(source: UserSourceType): string {
  switch (source) {
    case "ios-app":
      return "iOS App";
    case "android-app":
      return "Android App";
    case "desktop":
      return "Desktop web";
    case "mobile":
      return "Mobile web";
    case "tablet":
      return "Tablet web";
    default:
      return "Unknown";
  }
}

/**
 * Produces a short, readable device/browser label for admin session lists.
 */
export function parseUserAgentSummary(
  userAgent: string | null | undefined
): string {
  const ua = userAgent?.trim() ?? "";
  if (!ua) return "Unknown device";

  const source = getUserSourceFromUserAgent(ua);
  if (source === "ios-app") return "Actnow iOS App";
  if (source === "android-app") return "Actnow Android App";

  let browser = "Browser";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\/|opera/i.test(ua)) browser = "Opera";
  else if (/firefox\/|fxios/i.test(ua)) browser = "Firefox";
  else if (/crios|chrome\//i.test(ua)) browser = "Chrome";
  else if (/safari\//i.test(ua)) browser = "Safari";

  let os = "";
  if (/iphone/i.test(ua)) os = "iPhone";
  else if (/ipad/i.test(ua)) os = "iPad";
  else if (/android/i.test(ua)) os = "Android";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/macintosh|mac os x/i.test(ua)) os = "macOS";
  else if (/cros/i.test(ua)) os = "ChromeOS";
  else if (/linux|x11/i.test(ua)) os = "Linux";

  return os ? `${browser} · ${os}` : browser;
}
