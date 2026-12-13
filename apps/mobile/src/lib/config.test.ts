import assert from "node:assert/strict";
import { test } from "node:test";
import { deviceLanguage, resolveApiOrigin } from "./config";

test("simulators default to the development Worker; physical devices can specify a LAN origin", () => {
  assert.equal(
    resolveApiOrigin(undefined, "ios", true),
    "http://localhost:3002"
  );
  assert.equal(resolveApiOrigin("", "android", true), "http://10.0.2.2:3002");
  assert.equal(
    resolveApiOrigin("http://192.168.0.10:3002/", "android", true),
    "http://192.168.0.10:3002"
  );
});

test("release builds use only a configured HTTPS API origin", () => {
  assert.equal(
    resolveApiOrigin("https://example.org/", "ios", false),
    "https://example.org"
  );
  for (const value of [
    undefined,
    "http://example.org",
    "https://example.org/api",
    "https://example.org?extra=1",
  ]) {
    assert.throws(() => resolveApiOrigin(value, "ios", false));
  }
});

test("follows the first supported system locale with an English fallback", () => {
  assert.equal(
    deviceLanguage([{ languageCode: "ja" }, { languageCode: "zh" }]),
    "zh"
  );
  assert.equal(
    deviceLanguage([{ languageCode: "en" }, { languageCode: "zh" }]),
    "en"
  );
  assert.equal(deviceLanguage([]), "en");
});
