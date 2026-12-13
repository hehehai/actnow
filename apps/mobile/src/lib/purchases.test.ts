import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPurchases,
  purchaseError,
  storeConfig,
  waitForEntitlement,
} from "./purchases-core";

test("blocks preview, missing bridge, test-store and missing or wrong platform keys", () => {
  assert.equal(storeConfig("ios", true, false, "appl_key"), "expoGo");
  assert.equal(storeConfig("android", false, false, "goog_key"), "native");
  for (const key of [undefined, " ", "test_mock", "goog_key"]) {
    assert.equal(storeConfig("ios", false, true, key), "key");
  }
  assert.deepEqual(storeConfig("android", false, true, " goog_key "), {
    apiKey: "goog_key",
  });
});

function item(id: string, period: string, price = "€9,99") {
  return {
    identifier: id,
    product: { identifier: id, subscriptionPeriod: period, priceString: price },
  };
}

function fixture() {
  const items = [item("actnow.pro:monthly", "P1M")];
  const calls: string[] = [];
  let id: string | undefined;
  const sdk = {
    isConfigured: async () => !!id,
    configure(options: { appUserID: string }) {
      id = options.appUserID;
      calls.push(`configure:${id}`);
    },
    getAppUserID: async () => id,
    isAnonymous: async () => id === "$RCAnonymousID:1",
    async logIn(user: string) {
      id = user;
      calls.push(`login:${id}`);
    },
    async logOut() {
      calls.push(`logout:${id}`);
      id = "$RCAnonymousID:1";
    },
    async getOfferings() {
      calls.push(`offers:${id}`);
      return { current: { availablePackages: items } };
    },
    async purchasePackage(pkg: (typeof items)[number]) {
      assert.ok(items.includes(pkg));
      calls.push(`purchase:${id}:${pkg.identifier}`);
    },
    async restorePurchases() {
      calls.push(`restore:${id}`);
      return { activeSubscriptions: [items[0].identifier] };
    },
  };
  // Native SDK responses have many more fields than the ones consumed here.
  const client = createPurchases(
    sdk as unknown as Parameters<typeof createPurchases>[0],
    "appl_key"
  );
  return { calls, client, items, sdk };
}

test("lists only webhook-compatible subscriptions at localized store prices and buys the exact package", async () => {
  const { client, calls, items } = fixture();
  items.push(
    item("actnow.pro_plus_annual", "P1Y", "€49,99"),
    item("pro_weekly", "P1W", "€2,99"),
    item("product_monthly", "P1M"),
    item("pro_quarterly", "P3M"),
    item("pro_yearly", "P1Y", "")
  );
  const offers = await client.forUser("alice").offers();
  assert.deepEqual(
    offers.map(({ plan, cycle, price }) => [plan, cycle, price]),
    [
      ["PRO", "monthly", "€9,99"],
      ["PRO_PLUS", "yearly", "€49,99"],
      ["PRO", "weekly", "€2,99"],
    ]
  );
  assert.equal(await offers[1].purchase(), undefined);
  assert.deepEqual(calls, [
    "configure:alice",
    "offers:alice",
    "purchase:alice:actnow.pro_plus_annual",
  ]);
});

test("never configures an anonymous ID and invalidates stale checkout and restore on logout", async () => {
  const { client, calls } = fixture();
  for (const id of ["", " ", "$RCAnonymousID:1"])
    assert.throws(() => client.forUser(id));
  const alice = client.forUser("alice");
  const [offer] = await alice.offers();
  const queued = offer.purchase();
  const logout = client.reset();
  await assert.rejects(queued, /Account changed/);
  await logout;
  await assert.rejects(alice.restore(), /Account changed/);
  await client.forUser("bob").restore();
  assert.deepEqual(calls, [
    "configure:alice",
    "offers:alice",
    "logout:alice",
    "login:bob",
    "restore:bob",
  ]);
});

test("a failed identity switch cannot use the previous account's receipt", async () => {
  const { client, calls, sdk } = fixture();
  const [offer] = await client.forUser("alice").offers();
  sdk.logIn = async () => {};
  await assert.rejects(client.forUser("bob").restore(), /mismatch/);
  await assert.rejects(offer.purchase(), /Account changed/);
  assert.deepEqual(calls, ["configure:alice", "offers:alice"]);
});

test("finishes an in-flight native purchase before changing the SDK identity", async () => {
  const { client, sdk, calls } = fixture();
  const [offer] = await client.forUser("alice").offers();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  sdk.purchasePackage = async () => {
    started.resolve();
    await release.promise;
    calls.push("finished");
  };
  const transaction = offer.purchase();
  await started.promise;
  const restore = client.forUser("bob").restore();
  release.resolve();
  await assert.rejects(transaction, /Account changed/);
  await restore;
  assert.deepEqual(calls.slice(-3), ["finished", "login:bob", "restore:bob"]);
});

test("only server confirmation grants access, with bounded retries and account cancellation", async () => {
  const results = [null, { plan: "FREE" }, { plan: "PRO_PLUS" }];
  const refresh = async () => results.shift() ?? null;
  assert.equal(await waitForEntitlement(refresh, () => true, [0, 0]), false);
  assert.equal(await waitForEntitlement(refresh, () => false, [0]), false);
  assert.equal(await waitForEntitlement(refresh, () => true, [0]), true);
});

test("distinguishes cancellation, pending payments and receipts owned by other accounts", () => {
  assert.equal(purchaseError({ code: "1" }), "cancelled");
  assert.equal(purchaseError({ code: "20" }), "pending");
  assert.equal(purchaseError({ code: "13" }), "otherAccount");
  assert.equal(purchaseError(new Error()), "failed");
});
