import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runWithRuntimeEnv } from "@actnow/common/runtime-env";
import {
  extractClientIpAddress,
  getCloudflareSessionIpInfo,
  inferLoginProviderFromContext,
  type CloudflareRequest,
} from "./session-tracking";
import {
  normalizeSignupLanguage,
  readSignupLanguageFromAcceptLanguage,
  readSignupLanguageFromBody,
  readSignupLanguageFromCookie,
  rememberSignupLanguage,
  resolveSignupLanguageFromRequest,
  takeSignupLanguage,
} from "./signup-language";

describe("signup-language", () => {
  it("normalizes supported locales including pt-BR and zh-CN", () => {
    assert.equal(normalizeSignupLanguage("en"), "en");
    assert.equal(normalizeSignupLanguage("pt-BR"), "pt");
    assert.equal(normalizeSignupLanguage("zh-CN"), "zh");
    assert.equal(normalizeSignupLanguage("ja-JP"), "ja");
    assert.equal(normalizeSignupLanguage("ko"), "ko");
    assert.equal(normalizeSignupLanguage("es-AR"), "es");
    assert.equal(normalizeSignupLanguage("de-DE"), undefined);
  });

  it("reads explicit signupLanguage from supported auth paths", () => {
    assert.equal(
      readSignupLanguageFromBody("/sign-up/email", { signupLanguage: "pt-BR" }),
      "pt"
    );
    assert.equal(
      readSignupLanguageFromBody("/sign-in/social", { signupLanguage: "ja" }),
      "ja"
    );
    assert.equal(
      readSignupLanguageFromBody("/sign-in/email", { signupLanguage: "ja" }),
      undefined
    );
  });

  it("parses ACTNOW_LOCALE cookie and Accept-Language quality weights", () => {
    assert.equal(
      readSignupLanguageFromCookie("foo=1; ACTNOW_LOCALE=ko; bar=2"),
      "ko"
    );
    assert.equal(readSignupLanguageFromCookie("ACTNOW_LOCALE=zh-CN"), "zh");
    assert.equal(
      readSignupLanguageFromAcceptLanguage(
        "fr-FR,fr;q=0.9,ja-JP;q=0.8,en;q=0.7"
      ),
      "ja"
    );
    assert.equal(
      readSignupLanguageFromAcceptLanguage("en-US;q=0.6,pt-BR;q=0.9"),
      "pt"
    );
  });

  it("resolves language with priority body > cookie > Accept-Language", async () => {
    const req = new Request("https://actnow.dev/api/auth/sign-up/email", {
      headers: {
        cookie: "ACTNOW_LOCALE=ko",
        "accept-language": "ja-JP,ja;q=0.9",
      },
    });

    assert.equal(
      resolveSignupLanguageFromRequest(req, "/sign-up/email", {
        signupLanguage: "pt-BR",
      }),
      "pt"
    );
    assert.equal(
      resolveSignupLanguageFromRequest(req, "/sign-up/email", {}),
      "ko"
    );

    await rememberSignupLanguage(req, "/sign-up/email", {
      signupLanguage: "es",
    });
    assert.equal(await takeSignupLanguage(req), "es");
    // After consuming WeakMap entry, falls back to cookie
    assert.equal(await takeSignupLanguage(req), "ko");
  });
});

describe("session-tracking helpers", () => {
  it("trusts only Cloudflare client IP outside development", () => {
    const req = new Request("https://actnow.dev/api/auth/sign-in/email", {
      headers: {
        "cf-connecting-ip": "203.0.113.42",
        "x-forwarded-for": "198.51.100.7, 10.0.0.1",
      },
    });

    assert.equal(extractClientIpAddress(req), "203.0.113.42");

    const proxyReq = new Request("https://actnow.dev/api/auth/sign-in/email", {
      headers: {
        "x-forwarded-for": "198.51.100.7, 10.0.0.1",
      },
    });
    runWithRuntimeEnv({ NODE_ENV: "production" }, () => {
      assert.equal(extractClientIpAddress(proxyReq), null);
    });
    runWithRuntimeEnv({ NODE_ENV: "development" }, () => {
      assert.equal(extractClientIpAddress(proxyReq), "198.51.100.7");
    });
  });

  it("extracts Cloudflare geolocation and ASN metadata from request.cf", () => {
    const req = new Request(
      "https://actnow.dev/api/auth/callback/google"
    ) as CloudflareRequest;
    req.cf = {
      country: "JP",
      continent: "AS",
      city: "Tokyo",
      region: "Tokyo",
      regionCode: "13",
      timezone: "Asia/Tokyo",
      latitude: "35.6895",
      longitude: "139.6917",
      postalCode: "100-0001",
      asn: 2516,
      asOrganization: "KDDI CORPORATION",
    };

    const info = getCloudflareSessionIpInfo(req);
    assert.deepEqual(info, {
      source: "cloudflare",
      countryCode: "JP",
      continent: "AS",
      city: "Tokyo",
      region: "Tokyo",
      regionCode: "13",
      timezone: "Asia/Tokyo",
      latitude: "35.6895",
      longitude: "139.6917",
      postalCode: "100-0001",
      asn: 2516,
      asOrganization: "KDDI CORPORATION",
    });
  });

  it("falls back to the country header and ignores unknown country codes", () => {
    const req = new Request("https://actnow.dev", {
      headers: { "cf-ipcountry": "jp" },
    }) as CloudflareRequest;
    req.cf = { country: "XX" };
    assert.equal(getCloudflareSessionIpInfo(req)?.countryCode, "JP");
    req.headers.set("cf-ipcountry", "XX");
    assert.equal(getCloudflareSessionIpInfo(req), undefined);
  });

  it("infers login provider from auth path and social body", () => {
    assert.equal(
      inferLoginProviderFromContext({
        path: "/callback/:id",
        request: new Request("https://actnow.dev/api/auth/callback/github"),
      }),
      "github"
    );
    assert.equal(
      inferLoginProviderFromContext({ path: "/callback/google" }),
      "google"
    );
    assert.equal(
      inferLoginProviderFromContext({ path: "/callback/github" }),
      "github"
    );
    assert.equal(
      inferLoginProviderFromContext({
        path: "/sign-in/social",
        body: { provider: "github" },
      }),
      "github"
    );
    assert.equal(
      inferLoginProviderFromContext({ path: "/sign-in/email" }),
      "credential"
    );
    assert.equal(
      inferLoginProviderFromContext({ path: "/sign-in/email-otp" }),
      "email-otp"
    );
    assert.equal(
      inferLoginProviderFromContext({ path: "/magic-link/verify" }),
      "magic-link"
    );
  });
});
