import { getRuntimeEnv, isDevelopment } from "./runtime-env";

export const RATE_LIMIT_POLICIES = {
  edge: {
    binding: "ACTNOW_EDGE_RATE_LIMITER",
    bucket: "edge",
    scope: "ip",
    failOpen: true,
  },
  webhook: {
    binding: "ACTNOW_EDGE_RATE_LIMITER",
    bucket: "webhook",
    scope: "ip",
    failOpen: true,
  },
  auth: {
    binding: "ACTNOW_AUTH_RATE_LIMITER",
    bucket: "auth",
    scope: "ip",
    failOpen: false,
    ipv6Prefix: 64,
  },
} as const;

export type RateLimitPolicy = keyof typeof RATE_LIMIT_POLICIES;
export type RateLimitBindingName =
  (typeof RATE_LIMIT_POLICIES)[RateLimitPolicy]["binding"];

export const RATE_LIMIT_RETRY_AFTER_SECONDS = 60;

export type RateLimitDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason: "limited" | "unavailable";
      retryAfterSeconds: number;
    };

type RateLimitBinding = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), geolocation=(), microphone=()",
  "x-permitted-cross-domain-policies": "none",
};

function isRateLimitBinding(value: unknown): value is RateLimitBinding {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { limit?: unknown }).limit === "function"
  );
}

/** Only trust Cloudflare's client address in production; forwarded headers are local-only. */
export function getHeadersClientIp(headers: Headers): string | null {
  const cloudflareIp = headers.get("CF-Connecting-IP")?.trim();
  if (cloudflareIp) return cloudflareIp;
  if (isDevelopment()) {
    return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  }
  return null;
}

export function getRequestClientIp(request: Request): string | null {
  return getHeadersClientIp(request.headers);
}

/** Expands an IPv6 address to its 8 hextets; null when it is not one. */
function ipv6Hextets(address: string): string[] | null {
  if (!address.includes(":")) return null;
  let value = address.split("%")[0]!.toLowerCase();
  const ipv4Tail = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u.exec(value);
  if (ipv4Tail) {
    const [a, b, c, d] = ipv4Tail.slice(1).map(Number) as [
      number,
      number,
      number,
      number,
    ];
    if ([a, b, c, d].some((part) => part > 255)) return null;
    value =
      value.slice(0, ipv4Tail.index) +
      `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const hextets = [
    ...head,
    ...Array<string>(halves.length === 2 ? missing : 0).fill("0"),
    ...tail,
  ];
  if (hextets.some((part) => !/^[0-9a-f]{1,4}$/u.test(part))) return null;
  return hextets.map((part) => part.replace(/^0+(?=.)/u, ""));
}

/**
 * Normalizes an IP for rate-limit keys:
 * - IPv4 address as is
 * - IPv6 address collapsed to its /64 subscriber prefix
 * - IPv4-mapped IPv6 (`::ffff:1.2.3.4`) normalized to its IPv4 address
 */
export function rateLimitIpIdentity(address: string): string {
  const trimmed = address.trim();
  const hextets = ipv6Hextets(trimmed);
  if (!hextets) return trimmed;
  if (
    hextets.slice(0, 5).every((part) => part === "0") &&
    hextets[5] === "ffff"
  ) {
    const high = Number.parseInt(hextets[6]!, 16);
    const low = Number.parseInt(hextets[7]!, 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return `${hextets.slice(0, 4).join(":")}::/64`;
}

const reportedFaults = new WeakMap<object, Set<string>>();
function reportUnavailable(policy: RateLimitPolicy, cause: string) {
  const env = getRuntimeEnv();
  const reported = reportedFaults.get(env) ?? new Set<string>();
  const key = `${policy}:${cause}`;
  if (reported.has(key)) return;
  reported.add(key);
  reportedFaults.set(env, reported);
  console.warn("[security.rate_limit] unavailable", { policy, cause });
}

/**
 * Cloudflare native `[[ratelimits]]` binding check. Fail-open in development so
 * local dev never breaks when bindings are absent.
 */
export async function checkRateLimit(
  policy: RateLimitPolicy,
  identity: string | null | undefined
): Promise<RateLimitDecision> {
  const rule = RATE_LIMIT_POLICIES[policy];
  const unavailable = (cause: string): RateLimitDecision => {
    if (!isDevelopment()) reportUnavailable(policy, cause);
    return rule.failOpen || isDevelopment()
      ? { allowed: true }
      : {
          allowed: false,
          reason: "unavailable",
          retryAfterSeconds: RATE_LIMIT_RETRY_AFTER_SECONDS,
        };
  };

  if (!identity) return unavailable("identity_missing");
  const binding = getRuntimeEnv()[rule.binding];
  if (!isRateLimitBinding(binding)) return unavailable("binding_missing");

  try {
    const key =
      rule.scope === "ip" && "ipv6Prefix" in rule && rule.ipv6Prefix === 64
        ? rateLimitIpIdentity(identity)
        : identity;
    const result = await binding.limit({
      key: `${rule.bucket}:${rule.scope}:${key}`,
    });
    return result.success
      ? { allowed: true }
      : {
          allowed: false,
          reason: "limited",
          retryAfterSeconds: RATE_LIMIT_RETRY_AFTER_SECONDS,
        };
  } catch {
    return unavailable("binding_failed");
  }
}

function edgePolicy(pathname: string): RateLimitPolicy | null {
  if (pathname === "/api/auth/get-session") return "edge";
  if (pathname.startsWith("/api/auth/")) return "auth";
  if (pathname.startsWith("/api/webhooks/")) return "webhook";
  if (pathname.startsWith("/api/rpc/")) return "edge";
  if (/^\/_server(?:Fn|fn)(?:\/|$)/u.test(pathname)) return "edge";
  return null;
}

/** Coarse edge admission guard before routing, auth, or D1. */
export async function enforceEdgeRequestRateLimit(
  request: Request
): Promise<Response | null> {
  const policy = edgePolicy(new URL(request.url).pathname);
  if (!policy) return null;

  const result = await checkRateLimit(policy, getRequestClientIp(request));
  if (result.allowed) return null;

  const unavailable = result.reason === "unavailable";
  return new Response(
    JSON.stringify({
      code: unavailable ? "RATE_LIMIT_UNAVAILABLE" : "TOO_MANY_REQUESTS",
      message: unavailable
        ? "Request protection is temporarily unavailable. Please try again later."
        : "Too many requests. Please try again later.",
    }),
    {
      status: unavailable ? 503 : 429,
      headers: {
        "cache-control": "no-store",
        "content-type": "application/json; charset=utf-8",
        "retry-after": String(result.retryAfterSeconds),
      },
    }
  );
}

/** Attaches standard production security headers without clobbering existing values. */
export function withSecurityHeaders(
  response: Response,
  request?: Request
): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  const isHttps = !request || new URL(request.url).protocol === "https:";
  if (
    !isDevelopment() &&
    isHttps &&
    !headers.has("strict-transport-security")
  ) {
    headers.set(
      "strict-transport-security",
      "max-age=31536000; includeSubDomains"
    );
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
