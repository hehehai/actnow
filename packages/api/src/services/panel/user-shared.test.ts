import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveMergedLoginSnapshot } from "./user-shared";

describe("resolveMergedLoginSnapshot", () => {
  it("preserves persisted lastLogin* metadata after the user signs out and session rows are deleted", () => {
    const persistedAt = new Date("2026-12-10T10:00:00.000Z");
    const snapshot = resolveMergedLoginSnapshot({
      persistedLoginAt: persistedAt,
      persistedIp: "203.0.113.18",
      persistedIpInfo: JSON.stringify({
        source: "cloudflare",
        countryCode: "JP",
        city: "Tokyo",
        timezone: "Asia/Tokyo",
        asn: 2516,
        asOrganization: "KDDI CORPORATION",
      }),
      persistedUserAgent: "ActnowMobile/1.0 (iOS; App)",
      persistedProvider: "apple",
      accountProviders: ["apple"],
    });

    assert.equal(
      snapshot.lastSignedIn?.toISOString(),
      persistedAt.toISOString()
    );
    assert.equal(snapshot.lastLoginIp, "203.0.113.18");
    assert.equal(snapshot.lastLoginCountryCode, "JP");
    assert.equal(snapshot.lastLoginCity, "Tokyo");
    assert.equal(snapshot.lastLoginSource, "ios-app");
    assert.equal(snapshot.lastLoginProvider, "apple");
    assert.deepEqual(snapshot.authProviders, ["apple"]);
  });

  it("prefers newer active session data over older persisted fields", () => {
    const olderPersisted = new Date("2026-12-01T10:00:00.000Z");
    const newerSession = new Date("2026-12-12T08:00:00.000Z");

    const snapshot = resolveMergedLoginSnapshot({
      persistedLoginAt: olderPersisted,
      persistedIp: "198.51.100.1",
      persistedIpInfo: JSON.stringify({
        source: "cloudflare",
        countryCode: "US",
        city: "New York",
      }),
      persistedUserAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0",
      persistedProvider: "google",
      sessionTimestamp: newerSession,
      sessionIp: "203.0.113.99",
      sessionIpInfo: JSON.stringify({
        source: "cloudflare",
        countryCode: "BR",
        city: "Sao Paulo",
      }),
      sessionUserAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Mobile/15E148 Safari/604.1",
      accountProviders: ["google", "credential"],
    });

    assert.equal(
      snapshot.lastSignedIn?.toISOString(),
      newerSession.toISOString()
    );
    assert.equal(snapshot.lastLoginIp, "203.0.113.99");
    assert.equal(snapshot.lastLoginCountryCode, "BR");
    assert.equal(snapshot.lastLoginCity, "Sao Paulo");
    assert.equal(snapshot.lastLoginSource, "mobile");
    assert.deepEqual(snapshot.authProviders, ["google", "credential"]);
  });

  it("does not reuse location data across different IP addresses", () => {
    const login = {
      persistedLoginAt: new Date("2026-12-01T00:00:00Z"),
      persistedIp: "192.0.2.1",
      persistedIpInfo: { source: "cloudflare", countryCode: "US" },
      sessionTimestamp: new Date("2026-12-02T00:00:00Z"),
    };
    const changed = resolveMergedLoginSnapshot({
      ...login,
      sessionIp: "192.0.2.2",
    });
    assert.equal(changed.lastLoginIp, "192.0.2.2");
    assert.equal(changed.lastLoginIpInfo, null);
    const same = resolveMergedLoginSnapshot({
      ...login,
      sessionIp: login.persistedIp,
    });
    assert.equal(same.lastLoginCountryCode, "US");
  });

  it("falls back to account providers for legacy users without login timestamps", () => {
    const snapshot = resolveMergedLoginSnapshot({
      accountProviders: ["google"],
    });

    assert.equal(snapshot.lastSignedIn, null);
    assert.equal(snapshot.lastLoginIp, null);
    assert.equal(snapshot.lastLoginSource, "unknown");
    assert.equal(snapshot.lastLoginProvider, "google");
    assert.deepEqual(snapshot.authProviders, ["google"]);
  });
});
