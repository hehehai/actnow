import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseSessionIpInfo } from "./session-ip";

describe("parseSessionIpInfo", () => {
  it("parses single-encoded Cloudflare IP JSON strings", () => {
    const raw = JSON.stringify({
      source: "cloudflare",
      countryCode: "JP",
      city: "Tokyo",
      region: "Tokyo",
      timezone: "Asia/Tokyo",
      asn: 2516,
      asOrganization: "KDDI CORPORATION",
    });

    assert.deepEqual(parseSessionIpInfo(raw), {
      source: "cloudflare",
      countryCode: "JP",
      city: "Tokyo",
      region: "Tokyo",
      timezone: "Asia/Tokyo",
      asn: 2516,
      asOrganization: "KDDI CORPORATION",
    });
  });

  it("parses legacy double-encoded JSON strings", () => {
    const doubleEncoded = JSON.stringify(
      JSON.stringify({
        source: "cloudflare",
        countryCode: " BR ",
        city: " Sao Paulo ",
        asn: 28573,
      })
    );

    assert.deepEqual(parseSessionIpInfo(doubleEncoded), {
      source: "cloudflare",
      countryCode: "BR",
      city: "Sao Paulo",
      asn: 28573,
    });
  });

  it("rejects malformed JSON, wrong source, and ignores non-finite ASN", () => {
    assert.equal(parseSessionIpInfo("not-json"), null);
    assert.equal(parseSessionIpInfo(null), null);
    assert.equal(parseSessionIpInfo(undefined), null);
    assert.equal(
      parseSessionIpInfo(
        JSON.stringify({ source: "other", countryCode: "US" })
      ),
      null
    );
    assert.deepEqual(
      parseSessionIpInfo({
        source: "cloudflare",
        countryCode: "US",
        asn: Number.NaN,
        city: "   ",
      }),
      {
        source: "cloudflare",
        countryCode: "US",
      }
    );
  });
});
