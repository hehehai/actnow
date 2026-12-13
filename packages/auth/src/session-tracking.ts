import { getRequestClientIp } from "@actnow/common/rate-limit";
import { normalizeCountryCode } from "@actnow/common/user-locale";
import type { SessionIpInfo } from "@actnow/db/schema/auth";

export type CloudflareRequest = Request & {
  cf?: {
    asn?: number | null;
    asOrganization?: string | null;
    city?: string | null;
    continent?: string | null;
    country?: string | null;
    latitude?: string | number | null;
    longitude?: string | number | null;
    postalCode?: string | null;
    region?: string | null;
    regionCode?: string | null;
    timezone?: string | null;
  };
};

/** Only trust Cloudflare's client address outside local development. */
export function extractClientIpAddress(request: Request | undefined) {
  return request ? getRequestClientIp(request) : null;
}

/**
 * Extracts Cloudflare geolocation and ASN metadata from `request.cf`
 * (falling back to the `cf-ipcountry` header if `request.cf` is absent).
 */
export function getCloudflareSessionIpInfo(
  request: Request | undefined
): SessionIpInfo | undefined {
  if (!request) return undefined;
  const cf = (request as CloudflareRequest).cf;

  const getString = (value: string | number | null | undefined) => {
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
    if (typeof value !== "string") return undefined;
    const normalized = value.trim();
    return normalized || undefined;
  };

  const countryCode =
    normalizeCountryCode(cf?.country) ??
    normalizeCountryCode(request.headers.get("cf-ipcountry"));
  if (cf) {
    const continent = getString(cf.continent);
    const city = getString(cf.city);
    const region = getString(cf.region);
    const regionCode = getString(cf.regionCode);
    const timezone = getString(cf.timezone);
    const latitude = getString(cf.latitude);
    const longitude = getString(cf.longitude);
    const postalCode = getString(cf.postalCode);
    const asn =
      typeof cf.asn === "number" && Number.isFinite(cf.asn)
        ? cf.asn
        : undefined;
    const asOrganization = getString(cf.asOrganization);

    const hasAnyField = Boolean(
      countryCode ||
      continent ||
      city ||
      region ||
      regionCode ||
      timezone ||
      latitude ||
      longitude ||
      postalCode ||
      asn !== undefined ||
      asOrganization
    );

    if (!hasAnyField) return undefined;

    return {
      source: "cloudflare",
      ...(countryCode ? { countryCode } : {}),
      ...(continent ? { continent } : {}),
      ...(city ? { city } : {}),
      ...(region ? { region } : {}),
      ...(regionCode ? { regionCode } : {}),
      ...(timezone ? { timezone } : {}),
      ...(latitude ? { latitude } : {}),
      ...(longitude ? { longitude } : {}),
      ...(postalCode ? { postalCode } : {}),
      ...(asn !== undefined ? { asn } : {}),
      ...(asOrganization ? { asOrganization } : {}),
    };
  }

  return countryCode ? { source: "cloudflare", countryCode } : undefined;
}

const KNOWN_LOGIN_PROVIDERS = new Set([
  "google",
  "credential",
  "email-otp",
  "magic-link",
  "github",
]);

/**
 * Infers the login provider from Better Auth's hook context (`path` / `body` / request URL).
 */
export function inferLoginProviderFromContext(context?: {
  path?: string;
  body?: unknown;
  request?: Request;
}): string | undefined {
  const path = context?.path?.toLowerCase() ?? "";
  let pathname = path;
  // Better Auth exposes the callback route pattern as /callback/:id.
  if ((!pathname || pathname.includes(":")) && context?.request) {
    try {
      pathname = new URL(context.request.url).pathname.toLowerCase();
    } catch {
      pathname = "";
    }
  }

  if (pathname.includes("/callback/google")) return "google";
  if (pathname.includes("/callback/github")) return "github";

  if (pathname.includes("email-otp")) return "email-otp";
  if (pathname.includes("magic-link")) return "magic-link";

  if (pathname.includes("/sign-in/social")) {
    const bodyProvider =
      context?.body && typeof context.body === "object"
        ? (context.body as Record<string, unknown>).provider
        : undefined;
    if (typeof bodyProvider === "string") {
      const normalized = bodyProvider.trim().toLowerCase();
      if (KNOWN_LOGIN_PROVIDERS.has(normalized)) {
        return normalized;
      }
    }
  }

  if (
    pathname.includes("/sign-in/email") ||
    pathname.includes("/sign-up/email")
  ) {
    return "credential";
  }

  return undefined;
}
