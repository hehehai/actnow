import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countryCodeToFlagEmoji,
  formatLocationSummary,
  getCountryDisplayName,
  getPrimaryLanguageBadge,
  getPrimaryLanguageFlag,
  getPrimaryLanguageLabel,
  getPrimaryLanguageZhLabel,
  normalizeCountryCode,
  normalizePrimaryLanguage,
} from "./user-locale";
import {
  getUserSourceFromUserAgent,
  getUserSourceLabel,
  getUserSourcePlatform,
  parseUserAgentSummary,
} from "./user-source";

describe("getUserSourceFromUserAgent", () => {
  it("recognizes Actnow native iOS and Android app markers", () => {
    assert.equal(
      getUserSourceFromUserAgent("ActnowMobile/1.0 (iOS; App)"),
      "ios-app"
    );
    assert.equal(
      getUserSourceFromUserAgent("ActnowMobile/1.0 (Android; App)"),
      "android-app"
    );
    assert.equal(
      getUserSourceFromUserAgent("Actnow/1.0 (iPhone; CFNetwork/1498.700.2)"),
      "ios-app"
    );
    assert.equal(
      getUserSourceFromUserAgent("ActnowApp/1.0.3 (Linux; Android 15)"),
      "android-app"
    );
  });

  it("recognizes generic React Native / Expo / CFNetwork / OkHttp native clients", () => {
    assert.equal(
      getUserSourceFromUserAgent("okhttp/4.12.0 (Linux; Android 15)"),
      "android-app"
    );
    assert.equal(
      getUserSourceFromUserAgent(
        "Expo/1017000 CFNetwork/1498.700.2 Darwin/23.6.0"
      ),
      "ios-app"
    );
    assert.equal(
      getUserSourceFromUserAgent(
        "Actnow/1.0 CFNetwork/1498.700.2 Darwin/23.6.0"
      ),
      "ios-app"
    );
  });

  it("separates mobile web, tablet web, and desktop browsers", () => {
    assert.equal(
      getUserSourceFromUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"
      ),
      "mobile"
    );
    assert.equal(
      getUserSourceFromUserAgent(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
      ),
      "mobile"
    );
    assert.equal(
      getUserSourceFromUserAgent(
        "Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1"
      ),
      "tablet"
    );
    assert.equal(
      getUserSourceFromUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
      ),
      "desktop"
    );
  });

  it("returns unknown for empty or unrecognized user agents", () => {
    assert.equal(getUserSourceFromUserAgent(null), "unknown");
    assert.equal(getUserSourceFromUserAgent(""), "unknown");
    assert.equal(getUserSourceFromUserAgent("custom-bot/1.0"), "unknown");
  });

  it("maps UserSourceType to coarse platform and human-readable labels", () => {
    assert.equal(getUserSourcePlatform("ios-app"), "ios");
    assert.equal(getUserSourcePlatform("android-app"), "android");
    assert.equal(getUserSourcePlatform("desktop"), "web");
    assert.equal(getUserSourcePlatform("mobile"), "web");
    assert.equal(getUserSourcePlatform("tablet"), "web");
    assert.equal(getUserSourcePlatform("unknown"), "unknown");
    assert.equal(getUserSourceLabel("ios-app"), "iOS App");
    assert.equal(getUserSourceLabel("desktop"), "Desktop web");
  });

  it("summarizes browser and OS cleanly for admin sessions", () => {
    assert.equal(
      parseUserAgentSummary(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
      ),
      "Chrome · macOS"
    );
    assert.equal(
      parseUserAgentSummary(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"
      ),
      "Safari · iPhone"
    );
    assert.equal(
      parseUserAgentSummary("ActnowMobile/1.0 (iOS; App)"),
      "Actnow iOS App"
    );
  });
});

describe("user-locale & country formatting helpers", () => {
  it("normalizes Actnow 6 locales including regional tags", () => {
    assert.equal(normalizePrimaryLanguage("en"), "en");
    assert.equal(normalizePrimaryLanguage("en-US"), "en");
    assert.equal(normalizePrimaryLanguage("pt-BR"), "pt");
    assert.equal(normalizePrimaryLanguage("pt_BR"), "pt");
    assert.equal(normalizePrimaryLanguage("ja-JP"), "ja");
    assert.equal(normalizePrimaryLanguage("KO"), "ko");
    assert.equal(normalizePrimaryLanguage("es-MX"), "es");
    assert.equal(normalizePrimaryLanguage("zh-CN"), "zh");
    assert.equal(normalizePrimaryLanguage("fr-FR"), undefined);
    assert.equal(normalizePrimaryLanguage(""), undefined);
    assert.equal(normalizePrimaryLanguage(null), undefined);
  });

  it("formats primary language badges, flags, and labels", () => {
    assert.equal(getPrimaryLanguageBadge("ja"), "JA");
    assert.equal(getPrimaryLanguageBadge("pt-BR"), "PT");
    assert.equal(getPrimaryLanguageLabel("ja"), "日本語");
    assert.equal(getPrimaryLanguageZhLabel("ko"), "韩语");
    assert.equal(getPrimaryLanguageFlag("pt"), "🇧🇷");
  });

  it("normalizes ISO country codes and converts to emoji flags and display names", () => {
    assert.equal(normalizeCountryCode("jp"), "JP");
    assert.equal(normalizeCountryCode(" US "), "US");
    assert.equal(normalizeCountryCode("XX"), null);
    assert.equal(normalizeCountryCode("T1"), null);
    assert.equal(normalizeCountryCode("USA"), null);
    assert.equal(countryCodeToFlagEmoji("JP"), "🇯🇵");
    assert.equal(countryCodeToFlagEmoji("br"), "🇧🇷");
    assert.equal(countryCodeToFlagEmoji("XX"), "");
    assert.ok(getCountryDisplayName("JP", "en")?.includes("Japan"));
    assert.equal(
      formatLocationSummary(
        { countryCode: "JP", city: "Tokyo", region: "Tokyo" },
        "en"
      ),
      "Japan · Tokyo"
    );
    assert.equal(
      formatLocationSummary({ countryCode: "BR", region: "Sao Paulo" }, "en"),
      "Brazil · Sao Paulo"
    );
  });
});
