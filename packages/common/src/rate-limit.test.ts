import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkRateLimit,
  enforceEdgeRequestRateLimit,
  getRequestClientIp,
  rateLimitIpIdentity,
  withSecurityHeaders,
} from "./rate-limit";
import { runWithRuntimeEnv } from "./runtime-env";

describe("rateLimitIpIdentity", () => {
  it("keeps IPv4 addresses unchanged", () => {
    assert.equal(rateLimitIpIdentity("203.0.113.42"), "203.0.113.42");
  });

  it("collapses IPv6 addresses to their /64 subscriber prefix", () => {
    assert.equal(
      rateLimitIpIdentity("2001:0db8:85a3:0001:0000:8a2e:0370:7334"),
      "2001:db8:85a3:1::/64"
    );
    assert.equal(
      rateLimitIpIdentity("2001:db8:85a3:1::abcd"),
      "2001:db8:85a3:1::/64"
    );
  });

  it("maps IPv4-mapped IPv6 addresses to IPv4", () => {
    assert.equal(rateLimitIpIdentity("::ffff:198.51.100.7"), "198.51.100.7");
  });
});

describe("getRequestClientIp", () => {
  it("trusts only CF-Connecting-IP in production", () => {
    runWithRuntimeEnv({ ACTNOW_RUNTIME_ENV: "production" }, () => {
      const spoofed = new Request("https://actnow.dev/api/rpc/test", {
        headers: { "x-forwarded-for": "1.2.3.4" },
      });
      assert.equal(getRequestClientIp(spoofed), null);

      const real = new Request("https://actnow.dev/api/rpc/test", {
        headers: {
          "CF-Connecting-IP": "198.51.100.12",
          "x-forwarded-for": "1.2.3.4",
        },
      });
      assert.equal(getRequestClientIp(real), "198.51.100.12");
    });
  });

  it("falls back to x-forwarded-for or local in development", () => {
    runWithRuntimeEnv({ ACTNOW_RUNTIME_ENV: "development" }, () => {
      const req = new Request("http://localhost:3002/api/rpc/test");
      assert.equal(getRequestClientIp(req), "local");
    });
  });
});

describe("withSecurityHeaders", () => {
  it("attaches all security headers and HSTS in production", () => {
    runWithRuntimeEnv({ ACTNOW_RUNTIME_ENV: "production" }, () => {
      const res = withSecurityHeaders(
        new Response("ok"),
        new Request("https://actnow.dev/")
      );
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
      assert.equal(
        res.headers.get("referrer-policy"),
        "strict-origin-when-cross-origin"
      );
      assert.equal(
        res.headers.get("permissions-policy"),
        "camera=(), geolocation=(), microphone=()"
      );
      assert.equal(
        res.headers.get("x-permitted-cross-domain-policies"),
        "none"
      );
      assert.equal(
        res.headers.get("strict-transport-security"),
        "max-age=31536000; includeSubDomains"
      );
    });
  });

  it("omits HSTS in development", () => {
    runWithRuntimeEnv({ ACTNOW_RUNTIME_ENV: "development" }, () => {
      const res = withSecurityHeaders(
        new Response("ok"),
        new Request("http://localhost:3002/")
      );
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("strict-transport-security"), null);
    });
  });
});

describe("checkRateLimit & enforceEdgeRequestRateLimit", () => {
  it("fails open in development when bindings are missing", async () => {
    const decision = await runWithRuntimeEnv(
      { ACTNOW_RUNTIME_ENV: "development" },
      () => checkRateLimit("auth", "user-123")
    );
    assert.deepEqual(decision, { allowed: true });
  });

  it("enforces Cloudflare binding limits and normalizes IPv6 keys for auth", async () => {
    const seenKeys: string[] = [];
    const env = {
      ACTNOW_RUNTIME_ENV: "production",
      ACTNOW_AUTH_RATE_LIMITER: {
        async limit({ key }: { key: string }) {
          seenKeys.push(key);
          return { success: false };
        },
      },
    };

    const req = new Request("https://actnow.dev/api/auth/sign-in/email", {
      method: "POST",
      headers: { "CF-Connecting-IP": "2001:db8:abcd:1::99" },
    });

    const res = await runWithRuntimeEnv(env, () =>
      enforceEdgeRequestRateLimit(req)
    );
    assert.ok(res);
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("retry-after"), "60");
    assert.deepEqual(seenKeys, ["auth:ip:2001:db8:abcd:1::/64"]);
  });
});
