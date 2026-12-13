import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { user } from "@actnow/db/schema/auth";
import { ORPCError } from "@orpc/server";
import type { ApiDb, ProtectedAppContext } from "../../lib/context-types";
import {
  ensureBillingCustomerService,
  getCurrentProfileService,
  syncBillingSnapshotService,
  updatePrimaryLanguageService,
} from "./user-service";

type MockUserRow = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: string | null;
  bio: string | null;
  socialLinks: Array<{ platform: string; url: string }>;
  primaryLanguage: string;
  stripeCustomerId?: string | null;
  revenueCatAppUserId?: string | null;
  subscriptionProvider: string | null;
  subscriptionPlan: string;
  subscriptionStatus: string;
  subscriptionCycle: string | null;
  subscriptionCurrentPeriodEnd: Date | null;
  subscriptionUpdatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function createMockContext(
  seedUser: MockUserRow,
  subscriptions: Record<string, unknown>[] = []
) {
  const state = { ...seedUser };
  const updateCalls: Array<{
    table: unknown;
    patch: Record<string, unknown>;
  }> = [];

  const db = {
    query: {
      user: {
        findFirst: async () => ({ ...state }),
      },
      account: {
        findFirst: async () => ({ id: "acc_cred_1" }),
      },
    },
    select: () => ({
      from: () => ({
        where: () => ({ orderBy: async () => subscriptions }),
      }),
    }),
    update: (table: unknown) => ({
      set: (patch: Record<string, unknown>) => ({
        where: async () => {
          updateCalls.push({ table, patch });
          if (table === user) {
            Object.assign(state, patch);
          }
        },
      }),
    }),
  };

  const context = {
    db: db as unknown as ApiDb,
    session: {
      user: { id: state.id },
      session: { id: "sess_1" },
    },
  } as unknown as ProtectedAppContext;

  return { context, state, updateCalls };
}

function makeSeedUser(overrides: Partial<MockUserRow> = {}): MockUserRow {
  const initialDate = new Date("2024-12-01T00:00:00.000Z");
  return {
    id: "user_locale_1",
    name: "Test User",
    email: "user@example.com",
    emailVerified: true,
    image: null,
    role: "user",
    bio: null,
    socialLinks: [],
    primaryLanguage: "en",
    subscriptionProvider: null,
    subscriptionPlan: "FREE",
    subscriptionStatus: "FREE",
    subscriptionCycle: null,
    subscriptionCurrentPeriodEnd: null,
    subscriptionUpdatedAt: null,
    createdAt: initialDate,
    updatedAt: initialDate,
    ...overrides,
  };
}

describe("user-service primaryLanguage persistence", () => {
  it("normalizes all 6 supported language variants and persists primaryLanguage + updatedAt", async () => {
    const cases: Array<[string, string]> = [
      ["en", "en"],
      ["en-US", "en"],
      ["pt", "pt"],
      ["pt-BR", "pt"],
      ["pt_BR", "pt"],
      ["ja", "ja"],
      ["ja-JP", "ja"],
      ["ko", "ko"],
      ["KO", "ko"],
      ["es", "es"],
      ["es-MX", "es"],
      ["zh", "zh"],
      ["zh-CN", "zh"],
      ["zh-Hans", "zh"],
    ];

    const seed = makeSeedUser();
    const { context, state, updateCalls } = createMockContext(seed);

    for (const [input, expected] of cases) {
      const prevUpdatedAt = state.updatedAt.getTime();
      const result = await updatePrimaryLanguageService(context, {
        language: input,
      });

      assert.deepEqual(result, { primaryLanguage: expected });
      assert.equal(state.primaryLanguage, expected);
      assert.ok(state.updatedAt instanceof Date);
      assert.ok(state.updatedAt.getTime() >= prevUpdatedAt);
    }

    assert.equal(updateCalls.length, cases.length);
    assert.equal(updateCalls.at(-1)?.table, user);
    assert.equal(updateCalls.at(-1)?.patch.primaryLanguage, "zh");
    assert.ok(updateCalls.at(-1)?.patch.updatedAt instanceof Date);
  });

  it("accepts direct string argument as well as object payload", async () => {
    const { context, state } = createMockContext(makeSeedUser());
    const result = await updatePrimaryLanguageService(context, "pt-BR");

    assert.deepEqual(result, { primaryLanguage: "pt" });
    assert.equal(state.primaryLanguage, "pt");
  });

  it("rejects unsupported languages with BAD_REQUEST without touching D1", async () => {
    const { context, state, updateCalls } = createMockContext(
      makeSeedUser({ primaryLanguage: "ja" })
    );

    for (const invalid of ["fr-FR", "de", "", "   ", "xx"]) {
      await assert.rejects(
        () => updatePrimaryLanguageService(context, { language: invalid }),
        (error: unknown) =>
          error instanceof ORPCError && error.code === "BAD_REQUEST"
      );
    }

    assert.equal(state.primaryLanguage, "ja");
    assert.equal(updateCalls.length, 0);
  });

  it("returns normalized primaryLanguage from getCurrentProfileService", async () => {
    const { context } = createMockContext(
      makeSeedUser({ primaryLanguage: "zh-CN" })
    );
    const profile = await getCurrentProfileService(context);

    assert.ok(profile);
    assert.equal(profile.primaryLanguage, "zh");
    assert.equal(profile.hasCredential, true);
  });

  it("falls back to default 'en' in getCurrentProfileService when stored primaryLanguage is invalid", async () => {
    const { context } = createMockContext(
      makeSeedUser({ primaryLanguage: "" })
    );
    const profile = await getCurrentProfileService(context);

    assert.ok(profile);
    assert.equal(profile.primaryLanguage, "en");
  });
});

describe("user-service billing", () => {
  it("initializes the RevenueCat identity once without replacing the Stripe customer", async () => {
    const { context, state, updateCalls } = createMockContext(
      makeSeedUser({ stripeCustomerId: "cus_1" })
    );
    await ensureBillingCustomerService(context);
    const result = await ensureBillingCustomerService(context);
    assert.equal(state.revenueCatAppUserId, state.id);
    assert.equal(result.id, "cus_1");
    assert.equal(updateCalls.length, 1);
  });

  it("restores a mobile plan after a manual grant expires", async () => {
    const updatedAt = new Date("2024-12-01T00:00:00Z");
    const { context, state } = createMockContext(makeSeedUser(), [
      {
        provider: "manual",
        plan: "PRO_PLUS",
        status: "ACTIVE",
        cycle: "manual",
        currentPeriodEnd: updatedAt,
        updatedAt,
      },
      {
        provider: "google",
        plan: "PRO",
        status: "ACTIVE",
        cycle: "yearly",
        currentPeriodEnd: null,
        updatedAt,
      },
    ]);
    const result = await syncBillingSnapshotService(context);
    assert.equal(state.subscriptionProvider, "google");
    assert.equal(state.subscriptionPlan, "PRO");
    assert.equal(state.subscriptionUpdatedAt, updatedAt);
    assert.deepEqual(
      (await getCurrentProfileService(context))?.subscription,
      result.subscription
    );
  });

  it("does not clear a legacy subscription when the ledger is empty", async () => {
    const { context, updateCalls } = createMockContext(
      makeSeedUser({ subscriptionStatus: "ACTIVE", subscriptionPlan: "PRO" })
    );
    const result = await syncBillingSnapshotService(context);
    assert.equal(result.subscription.plan, "PRO");
    assert.equal(updateCalls.length, 0);
  });
});
