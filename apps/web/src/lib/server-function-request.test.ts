import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isServerFunctionPath,
  isUntrustedServerFunctionRequest,
  normalizeServerFunctionRequest,
  untrustedServerFunctionResponse,
} from "./server-function-request";

describe("server-function-request", () => {
  it("detects both canonical and legacy lowercased serverFn paths", () => {
    assert.equal(isServerFunctionPath("/_serverFn/abc123"), true);
    assert.equal(isServerFunctionPath("/_serverfn/abc123"), true);
    assert.equal(isServerFunctionPath("/prices"), false);
  });

  it("normalizes legacy lowercase /_serverfn/ prefix without losing opaque IDs", () => {
    const req = new Request(
      "https://actnow.dev/_serverfn/MyCaseSensitiveId?x=1"
    );
    const normalized = normalizeServerFunctionRequest(req);
    assert.equal(
      normalized.url,
      "https://actnow.dev/_serverFn/MyCaseSensitiveId?x=1"
    );
  });

  it("blocks untrusted navigations and requests missing x-tsr-serverfn header", () => {
    const missingHeader = new Request("https://actnow.dev/_serverFn/abc");
    assert.equal(isUntrustedServerFunctionRequest(missingHeader), true);

    const navigateReq = new Request("https://actnow.dev/_serverFn/abc", {
      headers: {
        "x-tsr-serverfn": "true",
        "sec-fetch-mode": "navigate",
      },
    });
    assert.equal(isUntrustedServerFunctionRequest(navigateReq), true);

    const iframeReq = new Request("https://actnow.dev/_serverFn/abc", {
      headers: {
        "x-tsr-serverfn": "true",
        "sec-fetch-dest": "iframe",
      },
    });
    assert.equal(isUntrustedServerFunctionRequest(iframeReq), true);

    const trusted = new Request("https://actnow.dev/_serverFn/abc", {
      method: "POST",
      headers: {
        "x-tsr-serverfn": "true",
        "sec-fetch-mode": "cors",
        "sec-fetch-dest": "empty",
      },
    });
    assert.equal(isUntrustedServerFunctionRequest(trusted), false);

    const forbidden = untrustedServerFunctionResponse();
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.headers.get("cache-control"), "no-store");
  });
});
