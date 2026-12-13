import {
  DEFAULT_PRIMARY_LANGUAGE,
  normalizePrimaryLanguage,
  type PrimaryLanguageCode,
} from "@actnow/common/user-locale";
import { addOAuthServerContext, getOAuthState } from "better-auth/api";

export { DEFAULT_PRIMARY_LANGUAGE };

export const SIGNUP_LANGUAGE_FIELD = "signupLanguage";
export const LOCALE_COOKIE_NAME = "ACTNOW_LOCALE";
export const SIGNUP_LANGUAGE_PATHS: ReadonlySet<string> = new Set([
  "/sign-up/email",
  "/sign-in/social",
  "/sign-in/email-otp",
  "/email-otp/verify-email",
  "/magic-link/verify",
]);

const SOCIAL_SIGN_IN_PATH = "/sign-in/social";
const OAUTH_CONTEXT_KEY = "actnowSignupLanguage";

/**
 * Keeps the resolved signup language for the active request until Better Auth's
 * `user.create.before` database hook runs.
 */
const requestedLanguages = new WeakMap<Request, PrimaryLanguageCode>();

export function normalizeSignupLanguage(
  value: unknown
): PrimaryLanguageCode | undefined {
  return normalizePrimaryLanguage(value);
}

export function readSignupLanguageFromBody(
  path: string | undefined,
  body: unknown
): PrimaryLanguageCode | undefined {
  if (!path || !SIGNUP_LANGUAGE_PATHS.has(path)) return undefined;
  if (!body || typeof body !== "object") return undefined;
  const value = (body as Record<string, unknown>)[SIGNUP_LANGUAGE_FIELD];
  return normalizeSignupLanguage(value);
}

export function readSignupLanguageFromCookie(
  cookieHeader: string | null | undefined
): PrimaryLanguageCode | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${LOCALE_COOKIE_NAME}=`)) continue;
    const raw = trimmed.slice(LOCALE_COOKIE_NAME.length + 1).trim();
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      // Keep raw value if malformed.
    }
    return normalizeSignupLanguage(decoded);
  }
  return undefined;
}

export function readSignupLanguageFromAcceptLanguage(
  acceptLanguage: string | null | undefined
): PrimaryLanguageCode | undefined {
  if (!acceptLanguage) return undefined;

  const parsed = acceptLanguage
    .split(",")
    .map((entry, index) => {
      const [rawTag, ...params] = entry.trim().split(";");
      const tag = rawTag?.trim() ?? "";
      let q = 1;
      for (const param of params) {
        const trimmed = param.trim().toLowerCase();
        if (trimmed.startsWith("q=")) {
          const parsedQ = Number.parseFloat(trimmed.slice(2));
          if (Number.isFinite(parsedQ)) {
            q = parsedQ;
          }
        }
      }
      return { tag, q, index };
    })
    .filter((item) => item.tag && item.tag !== "*" && item.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);

  for (const item of parsed) {
    const normalized = normalizeSignupLanguage(item.tag);
    if (normalized) return normalized;
  }

  return undefined;
}

/**
 * Resolves the user's signup language in priority order:
 * 1. Explicit `signupLanguage` field in auth request body
 * 2. `ACTNOW_LOCALE` cookie
 * 3. `Accept-Language` header
 */
export function resolveSignupLanguageFromRequest(
  request: Request | undefined,
  path?: string,
  body?: unknown
): PrimaryLanguageCode | undefined {
  const fromBody = readSignupLanguageFromBody(path, body);
  if (fromBody) return fromBody;

  if (!request) return undefined;

  const fromCookie = readSignupLanguageFromCookie(
    request.headers.get("cookie")
  );
  if (fromCookie) return fromCookie;

  return readSignupLanguageFromAcceptLanguage(
    request.headers.get("accept-language")
  );
}

export async function rememberSignupLanguage(
  request: Request | undefined,
  path: string | undefined,
  body: unknown
): Promise<void> {
  if (!path || !SIGNUP_LANGUAGE_PATHS.has(path)) return;
  const language = resolveSignupLanguageFromRequest(request, path, body);
  if (!language) return;

  if (request) {
    requestedLanguages.set(request, language);
  }

  // Redirect OAuth flows create the user during the provider callback request:
  // store the resolved language inside Better Auth's server-side OAuth state.
  if (path === SOCIAL_SIGN_IN_PATH) {
    try {
      await addOAuthServerContext({ [OAUTH_CONTEXT_KEY]: language });
    } catch {
      // Outside an active OAuth state transaction (e.g. direct ID token sign-in).
    }
  }
}

async function readOAuthSignupLanguage(): Promise<
  PrimaryLanguageCode | undefined
> {
  try {
    const state = await getOAuthState();
    const value = (
      state?.serverContext as Record<string, unknown> | undefined
    )?.[OAUTH_CONTEXT_KEY];
    return normalizeSignupLanguage(value);
  } catch {
    return undefined;
  }
}

/**
 * Reads and consumes the language for a newly created user.
 * Falls back to OAuth server state, `ACTNOW_LOCALE` cookie, and `Accept-Language`.
 */
export async function takeSignupLanguage(
  request: Request | undefined
): Promise<PrimaryLanguageCode | undefined> {
  if (request) {
    const remembered = requestedLanguages.get(request);
    requestedLanguages.delete(request);
    if (remembered) return remembered;
  }

  return (
    (await readOAuthSignupLanguage()) ??
    resolveSignupLanguageFromRequest(request)
  );
}
