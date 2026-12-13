import assert from "node:assert/strict";
import { it } from "node:test";
import type { Context } from "@actnow/api/context";
import { appReferralRouter } from "@actnow/api/routers/app/referral";
import { referralPanelRouter } from "@actnow/api/routers/panel/referral";
import { UserRole } from "@actnow/common";
import {
  normalizeLandingPath,
  readReferralCookie,
} from "@actnow/common/referral";
import { user } from "@actnow/db/schema/auth";
import {
  referralAttributions,
  referralClicks,
} from "@actnow/db/schema/referrals";
import { createTestDatabase } from "@actnow/db/testing";
import { createRouterClient } from "@orpc/server";
import {
  buildReferralTargetUrl,
  extractReferralRouteCode,
  handleReferralShortLink,
  hashIpPrivacySafe,
} from "./referral-redirect";

it("matches only short links and keeps redirect targets local", () => {
  assert.equal(extractReferralRouteCode("/r/Alex-Studio/"), "alex-studio");
  for (const path of ["/r/", "/r/a/b", "/prices"]) {
    assert.equal(extractReferralRouteCode(path), null);
  }
  assert.equal(normalizeLandingPath("prices"), "/prices");
  for (const path of [
    "//example.org",
    "/\\example.org",
    "/%2fexample.org",
    "/x/..//example.org",
    "https://example.org",
    "/r/example",
    "/api/auth",
  ]) {
    assert.equal(normalizeLandingPath(path), null);
  }
  const { location } = buildReferralTargetUrl({
    origin: "https://actnow.dev",
    code: "alex",
    platform: "blog",
    landingPath: "/prices?utm_source=newsletter#plans",
    incomingSearchParams: new URLSearchParams(
      "utm_source=other&ref=other&utm_campaign=launch&token=private"
    ),
  });
  assert.equal(
    location,
    "/prices?utm_source=newsletter&ref=alex&utm_medium=referral&utm_campaign=launch#plans"
  );
});

it("tracks only active GET clicks and preserves the first campaign through sign-in", async (t) => {
  const { db, database, dispose } = await createTestDatabase();
  t.after(dispose);
  const account = {
    id: "alice",
    email: "alice@example.org",
    name: "Alice",
    role: UserRole.ADMIN,
  };
  await db.insert(user).values(account);
  const context = { db, session: { user: account } } as Context;
  const panel = createRouterClient(referralPanelRouter, { context });
  const app = createRouterClient(appReferralRouter, { context });
  const first = await panel.create({
    code: "Alex",
    partnerName: "Alex",
    landingPath: "/prices",
  });
  const second = await panel.create({
    code: "bob",
    partnerName: "Bob",
    status: "paused",
  });
  const visit = async (code: string, cookie = "", method = "GET") => {
    const pending: Promise<unknown>[] = [];
    const res = await handleReferralShortLink(
      new Request(`https://actnow.dev/r/${code}`, {
        method,
        headers: {
          cookie,
          "cf-connecting-ip": "203.0.113.42",
          referer: "https://example.org/?private=1",
        },
      }),
      { DB: database },
      { waitUntil: (p) => pending.push(p) }
    );
    await Promise.all(pending);
    assert.equal(res?.status, 302);
    assert.equal(res.headers.get("cache-control"), "no-store");
    return res.headers;
  };
  for (const code of ["missing", "bob", "x"]) {
    const headers = await visit(code);
    assert.equal(headers.get("location"), "/");
    assert.equal(headers.has("set-cookie"), false);
  }
  assert.equal((await visit("alex", "", "HEAD")).has("set-cookie"), false);
  assert.deepEqual(await db.select().from(referralClicks), []);
  const cookie = (await visit("Alex?utm_campaign=first%20touch")).get(
    "set-cookie"
  );
  assert.ok(cookie);
  assert.match(cookie, /Max-Age=2592000; SameSite=Lax; Secure/);
  const touch = readReferralCookie(`other=foo; ${cookie}`);
  assert.ok(touch);
  assert.equal(touch.linkId, first.id);
  assert.equal(touch.utmCampaign, "first touch");
  const [click] = await db.select().from(referralClicks);
  assert.equal(click?.ipHash, await hashIpPrivacySafe("203.0.113.42"));
  assert.equal(click?.referrer, "https://example.org/");

  const bob = { code: second.code, linkId: second.id };
  for (const input of [
    bob,
    { ...touch, code: "missing" },
    { ...touch, linkId: "old" },
  ]) {
    assert.deepEqual(await app.claimAttribution(input), {
      claimed: false,
      alreadyAttributed: false,
      code: null,
    });
  }
  await panel.toggleStatus({ id: second.id, status: "active" });
  assert.equal(
    (await visit("bob?utm_campaign=later", cookie)).has("set-cookie"),
    false
  );
  const claims = await Promise.all([
    app.claimAttribution(touch),
    app.claimAttribution(touch),
  ]);
  assert.equal(claims.filter((result) => result.claimed).length, 1);
  assert.deepEqual(await app.claimAttribution(bob), {
    claimed: false,
    alreadyAttributed: true,
    code: "alex",
  });
  const [row] = await db.select().from(referralAttributions);
  assert.equal(row?.utmCampaign, "first touch");
  const { summary } = await panel.list({ search: "alex" });
  assert.equal(summary.totalClicks, 1);
  assert.equal(summary.totalSignups, 1);
  await panel.delete({ id: first.id });
  await panel.create({ code: "alex", partnerName: "New partner" });
  assert.equal((await panel.list({ search: "alex" })).summary.totalSignups, 0);
  assert.ok((await visit("bob", cookie)).has("set-cookie"));
});
