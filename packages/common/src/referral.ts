export const REFERRAL_CODE_REGEX = /^[a-z0-9_-]{2,48}$/;
export const REFERRAL_COOKIE_NAME = "ACTNOW_REF";
export const REFERRAL_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

/** Validate both the original path and its URL-normalized redirect location. */
export function normalizeLandingPath(raw: string): string | null {
  const path = raw.trim() || "/";
  if (/^[a-z][a-z\d+.-]*:|^\/\/|[\\\r\n\t]/i.test(path)) return null;
  const url = new URL(
    path.startsWith("/") ? path : `/${path}`,
    "https://example.org"
  );
  // Dot segments can normalize to a protocol-relative path. Never redirect to
  // another short link (including itself) or an API endpoint.
  if (/^\/\/|^\/(r|api)(\/|$)|%2f|%5c/i.test(url.pathname)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export interface ReferralTouch {
  code: string;
  linkId: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
}

/** Read the complete first touch, not the UTM values of a later page view. */
export function readReferralCookie(
  cookies: string | null
): ReferralTouch | null {
  const prefix = `${REFERRAL_COOKIE_NAME}=`;
  const value = cookies
    ?.split(";")
    .find((part) => part.trim().startsWith(prefix));
  if (!value) return null;
  const params = new URLSearchParams(value.trim().slice(prefix.length));
  const code = params.get("code");
  const linkId = params.get("linkId");
  if (!code || !REFERRAL_CODE_REGEX.test(code) || !linkId || linkId.length > 64)
    return null;
  return {
    code,
    linkId,
    utmSource: params.get("utmSource")?.slice(0, 120) ?? "",
    utmMedium: params.get("utmMedium")?.slice(0, 120) ?? "",
    utmCampaign: params.get("utmCampaign")?.slice(0, 120) ?? "",
  };
}
