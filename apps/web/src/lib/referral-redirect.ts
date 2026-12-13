import { getRequestClientIp } from "@actnow/common/rate-limit";
import {
  normalizeLandingPath,
  readReferralCookie,
  REFERRAL_CODE_REGEX,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_COOKIE_NAME,
  type ReferralTouch,
} from "@actnow/common/referral";
import { and, createDb, eq, inArray } from "@actnow/db";
import { referralClicks, referralLinks } from "@actnow/db/schema/referrals";

export interface ReferralEdgeContext {
  waitUntil?(promise: Promise<unknown>): void;
}

export function extractReferralRouteCode(pathname: string): string | null {
  const match = /^\/r\/([^/]+)\/?$/i.exec(pathname);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]).trim().toLowerCase();
  } catch {
    return match[1].trim().toLowerCase();
  }
}

export function buildReferralTargetUrl(params: {
  origin: string;
  landingPath: string;
  code: string;
  platform: string;
  incomingSearchParams: URLSearchParams;
}): {
  location: string;
  fullUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
} {
  const safePath = normalizeLandingPath(params.landingPath) ?? "/";
  const target = new URL(safePath, params.origin);

  // Only forward campaign parameters, never arbitrary actions or auth tokens.
  const campaignValue = (key: string, fallback: string) =>
    (
      target.searchParams.get(key)?.trim() ||
      params.incomingSearchParams.get(key)?.trim() ||
      fallback
    ).slice(0, 120);
  const utmSource = campaignValue("utm_source", params.platform);
  const utmMedium = campaignValue("utm_medium", "referral");
  const utmCampaign = campaignValue("utm_campaign", params.code);
  for (const key of ["utm_term", "utm_content"]) {
    const value = campaignValue(key, "");
    if (value) target.searchParams.set(key, value);
  }

  target.searchParams.set("ref", params.code);
  target.searchParams.set("utm_source", utmSource);
  target.searchParams.set("utm_medium", utmMedium);
  target.searchParams.set("utm_campaign", utmCampaign);

  return {
    location: `${target.pathname}${target.search}${target.hash}`,
    fullUrl: target.toString(),
    utmSource,
    utmMedium,
    utmCampaign,
  };
}

export function buildReferralCookieHeader(
  requestUrl: URL,
  touch: ReferralTouch
): string {
  const value = new URLSearchParams({ ...touch });
  const secure = requestUrl.protocol === "https:" ? "; Secure" : "";
  return `${REFERRAL_COOKIE_NAME}=${value}; Path=/; Max-Age=${REFERRAL_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

export async function hashIpPrivacySafe(
  rawIp: string | null | undefined
): Promise<string | null> {
  const ip = rawIp?.trim();
  if (!ip) return null;
  const bytes = new TextEncoder().encode(ip);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  let hex = "";
  for (const b of new Uint8Array(digest)) {
    hex += b.toString(16).padStart(2, "0");
    if (hex.length >= 16) break;
  }
  return hex.slice(0, 16);
}

function fallbackHomeRedirect(): Response {
  return new Response(null, {
    status: 302,
    headers: {
      location: "/",
      "cache-control": "no-store",
    },
  });
}

/**
 * Cloudflare Worker edge handler for `GET /r/:code`.
 * Logs click non-blockingly via `ctx.waitUntil(...)`, sets the 30-day `ACTNOW_REF` cookie,
 * and redirects 302 to the configured landing path with UTM + ref parameters.
 */
export async function handleReferralShortLink(
  request: Request,
  env: Record<string, unknown>,
  ctx?: ReferralEdgeContext
): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return null;
  }

  const url = new URL(request.url);
  const rawCode = extractReferralRouteCode(url.pathname);
  if (rawCode === null) {
    return null;
  }

  if (!REFERRAL_CODE_REGEX.test(rawCode)) {
    return fallbackHomeRedirect();
  }

  const d1 = env.DB as Parameters<typeof createDb>[0] | undefined;
  if (!d1) {
    return fallbackHomeRedirect();
  }

  try {
    const db = createDb(d1);
    const first = readReferralCookie(request.headers.get("cookie"));
    const links = await db
      .select({
        id: referralLinks.id,
        code: referralLinks.code,
        platform: referralLinks.platform,
        landingPath: referralLinks.landingPath,
      })
      .from(referralLinks)
      .where(
        and(
          inArray(
            referralLinks.code,
            first ? [first.code, rawCode] : [rawCode]
          ),
          eq(referralLinks.status, "active")
        )
      );
    const link = links.find((row) => row.code === rawCode);

    if (!link) {
      return fallbackHomeRedirect();
    }

    const target = buildReferralTargetUrl({
      origin: url.origin,
      landingPath: link.landingPath,
      code: link.code,
      platform: link.platform,
      incomingSearchParams: url.searchParams,
    });

    const headers = new Headers({
      location: target.location,
      "cache-control": "no-store",
    });
    if (request.method === "GET") {
      // Never extend a valid first touch. Allow a new one after pause/deletion.
      if (
        !first ||
        !links.some((row) => row.id === first.linkId && row.code === first.code)
      ) {
        headers.set(
          "set-cookie",
          buildReferralCookieHeader(url, {
            code: link.code,
            linkId: link.id,
            utmSource: target.utmSource,
            utmMedium: target.utmMedium,
            utmCampaign: target.utmCampaign,
          })
        );
      }
      const country =
        request.headers.get("cf-ipcountry")?.trim().slice(0, 2) || null;
      const referrer =
        request.headers.get("referer")?.split(/[?#]/)[0]?.slice(0, 500) || null;
      const userAgent =
        request.headers.get("user-agent")?.slice(0, 500) || null;
      const clientIp = getRequestClientIp(request);

      const clickPromise = (async () => {
        const ipHash = await hashIpPrivacySafe(clientIp);
        await db.insert(referralClicks).values({
          id: crypto.randomUUID(),
          linkId: link.id,
          code: link.code,
          ipHash,
          country,
          referrer,
          userAgent,
          landingUrl: target.fullUrl.slice(0, 500),
          utmSource: target.utmSource,
          utmMedium: target.utmMedium,
          utmCampaign: target.utmCampaign,
          createdAt: new Date(),
        });
      })().catch(() => {
        // Click tracking must never fail the user redirect
      });

      if (ctx?.waitUntil) {
        ctx.waitUntil(clickPromise);
      } else {
        void clickPromise;
      }
    }

    return new Response(null, { status: 302, headers });
  } catch {
    return fallbackHomeRedirect();
  }
}
