import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getSnapshotFromBillingSubscriptions } from "@actnow/auth/subscription-snapshot";
import {
  manualSubscriptionUpdateSchema,
  SubscriptionCycle,
  SubscriptionPlan,
  SubscriptionProvider,
  SubscriptionStatus,
} from "@actnow/common";
import { user } from "@actnow/db/schema/auth";
import { eventLogs } from "@actnow/db/schema/events";
import { billingSubscriptions } from "@actnow/db/schema/billing";
import type { ApiDb } from "../../lib/context-types";
import {
  addManualSubscriptionDays,
  computeManualGrantPeriod,
  getManualSubscriptionExternalId,
  resolveUserSubscriptionOverview,
  setManualSubscription,
} from "./manual-subscription-service";

type UserRecord = {
  id: string;
  email: string;
  subscriptionProvider: string | null;
  subscriptionPlan: string;
  subscriptionStatus: string;
  subscriptionCycle: string | null;
  subscriptionCurrentPeriodEnd: Date | null;
  subscriptionUpdatedAt: Date | null;
  updatedAt?: Date;
};

type BillingRecord = {
  id: string;
  userId: string;
  provider: string;
  externalCustomerId: string | null;
  externalSubscriptionId: string | null;
  plan: string;
  cycle: string | null;
  status: string;
  currentPeriodEnd: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type EventLogRecord = Record<string, unknown>;

function createMockDb(seed: {
  users: UserRecord[];
  billing?: BillingRecord[];
}) {
  const users = [...seed.users];
  const billing: BillingRecord[] = [...(seed.billing ?? [])];
  const logs: EventLogRecord[] = [];

  const db = {
    select: () => ({
      from: (table: unknown) => {
        const makeResult = () => {
          if (table === user) {
            return users.slice();
          }
          if (table === billingSubscriptions) {
            return billing
              .slice()
              .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
          }
          return [];
        };

        const chain = {
          where: () => chain,
          orderBy: () => Promise.resolve(makeResult()),
          limit: (n: number) => Promise.resolve(makeResult().slice(0, n)),
        };
        return chain;
      },
    }),
    insert: (table: unknown) => ({
      values: (val: Record<string, unknown>) => {
        if (table === eventLogs) {
          logs.push(val);
          return Promise.resolve();
        }
        if (table === billingSubscriptions) {
          const row = val as unknown as BillingRecord;
          return {
            onConflictDoUpdate: ({ set }: { set: Partial<BillingRecord> }) => {
              const existingIdx = billing.findIndex(
                (item) =>
                  item.externalSubscriptionId === row.externalSubscriptionId
              );
              if (existingIdx >= 0) {
                billing[existingIdx] = {
                  ...billing[existingIdx]!,
                  ...set,
                };
              } else {
                billing.push(row);
              }
              return Promise.resolve();
            },
          };
        }
        return Promise.resolve();
      },
    }),
    update: (table: unknown) => ({
      set: (patch: Record<string, unknown>) => ({
        where: () => {
          if (table === user && users[0]) {
            Object.assign(users[0], patch);
          } else if (table === billingSubscriptions) {
            const manualIdx = billing.findIndex(
              (item) => item.provider === SubscriptionProvider.MANUAL
            );
            if (manualIdx >= 0) {
              Object.assign(billing[manualIdx]!, patch);
            }
          }
          return Promise.resolve();
        },
      }),
    }),
  };

  return {
    db: db as unknown as ApiDb,
    users,
    billing,
    logs,
  };
}

describe("manual-subscription-service", () => {
  const now = new Date("2026-12-12T10:00:00Z");

  it("requires an audit reason for every change and a plan and duration for grants", () => {
    const grant = { userId: "u_1", action: "GRANT", reason: " Trial " };
    assert.equal(
      manualSubscriptionUpdateSchema.safeParse(grant).success,
      false
    );
    assert.equal(
      manualSubscriptionUpdateSchema.safeParse({ ...grant, plan: "PRO" })
        .success,
      false
    );
    assert.equal(
      manualSubscriptionUpdateSchema.safeParse({ ...grant, duration: "7d" })
        .success,
      false
    );
    assert.equal(
      manualSubscriptionUpdateSchema.parse({
        ...grant,
        plan: "PRO_PLUS",
        duration: "lifetime",
      }).reason,
      "Trial"
    );
    const revoke = { ...grant, action: "REVOKE" };
    assert.equal(
      manualSubscriptionUpdateSchema.safeParse(revoke).success,
      true
    );
    assert.equal(
      manualSubscriptionUpdateSchema.safeParse({ ...revoke, reason: " " })
        .success,
      false
    );
    assert.equal(
      manualSubscriptionUpdateSchema.safeParse({
        ...revoke,
        reason: "x".repeat(501),
      }).success,
      false
    );
  });

  it("computes grant periods for 7d, 14d, 30d, 90d, 1y, lifetime, and extensions", () => {
    const fresh7d = computeManualGrantPeriod({
      plan: "PRO",
      duration: "7d",
      now,
    });
    assert.equal(fresh7d.cycle, SubscriptionCycle.MANUAL);
    assert.deepEqual(fresh7d.periodEnd, addManualSubscriptionDays(now, 7));

    const fresh1y = computeManualGrantPeriod({
      plan: "PRO_PLUS",
      duration: "1y",
      now,
    });
    assert.equal(fresh1y.cycle, SubscriptionCycle.MANUAL);
    assert.deepEqual(fresh1y.periodEnd, addManualSubscriptionDays(now, 365));

    const lifetime = computeManualGrantPeriod({
      plan: "PRO",
      duration: "lifetime",
      now,
    });
    assert.equal(lifetime.cycle, SubscriptionCycle.LIFETIME);
    assert.equal(lifetime.periodEnd, null);

    // Extending active same-plan grant stacks from existing periodEnd
    const existingEnd = addManualSubscriptionDays(now, 10);
    const extended = computeManualGrantPeriod({
      plan: "PRO",
      duration: "30d",
      existing: {
        plan: "PRO",
        status: SubscriptionStatus.ACTIVE,
        cycle: SubscriptionCycle.MANUAL,
        currentPeriodEnd: existingEnd,
      },
      now,
    });
    assert.deepEqual(
      extended.periodEnd,
      addManualSubscriptionDays(existingEnd, 30)
    );

    // Switching plan from PRO to PRO_PLUS resets from `now`
    const switched = computeManualGrantPeriod({
      plan: "PRO_PLUS",
      duration: "14d",
      existing: {
        plan: "PRO",
        status: SubscriptionStatus.ACTIVE,
        cycle: SubscriptionCycle.MANUAL,
        currentPeriodEnd: existingEnd,
      },
      now,
    });
    assert.deepEqual(switched.periodEnd, addManualSubscriptionDays(now, 14));
  });

  it("automatically falls back to FREE or natural subscription when manual grant expires", () => {
    const expiredEnd = new Date("2026-12-10T10:00:00Z");
    const futureStripeEnd = new Date("2027-01-12T10:00:00Z");

    // Only an expired manual grant -> FREE
    const onlyExpired = getSnapshotFromBillingSubscriptions(
      [
        {
          provider: SubscriptionProvider.MANUAL,
          plan: SubscriptionPlan.PRO,
          status: SubscriptionStatus.ACTIVE,
          cycle: SubscriptionCycle.MANUAL,
          currentPeriodEnd: expiredEnd,
        },
      ],
      now
    );
    assert.equal(onlyExpired.plan, SubscriptionPlan.FREE);
    assert.equal(onlyExpired.status, SubscriptionStatus.FREE);
    assert.equal(onlyExpired.provider, null);

    // Expired manual Pro+ + active Stripe Pro -> falls back to Stripe Pro
    const withNatural = resolveUserSubscriptionOverview({
      userRow: {
        subscriptionProvider: SubscriptionProvider.MANUAL,
        subscriptionPlan: SubscriptionPlan.PRO_PLUS,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
        subscriptionCycle: SubscriptionCycle.MANUAL,
        subscriptionCurrentPeriodEnd: expiredEnd,
      },
      billingRows: [
        {
          provider: SubscriptionProvider.MANUAL,
          plan: SubscriptionPlan.PRO_PLUS,
          status: SubscriptionStatus.ACTIVE,
          cycle: SubscriptionCycle.MANUAL,
          currentPeriodEnd: expiredEnd,
        },
        {
          provider: SubscriptionProvider.STRIPE,
          plan: SubscriptionPlan.PRO,
          status: SubscriptionStatus.ACTIVE,
          cycle: SubscriptionCycle.MONTHLY,
          currentPeriodEnd: futureStripeEnd,
        },
      ],
      now,
    });
    assert.equal(withNatural.plan, SubscriptionPlan.PRO);
    assert.equal(withNatural.provider, SubscriptionProvider.STRIPE);
    assert.equal(withNatural.manual.status, "EXPIRED");
    assert.equal(withNatural.manual.isActive, false);
    assert.equal(withNatural.natural.plan, SubscriptionPlan.PRO);
  });

  it("GRANT writes manual ledger + updates user + writes event_logs audit", async () => {
    const mock = createMockDb({
      users: [
        {
          id: "u_student_1",
          email: "student@uni.edu",
          subscriptionProvider: null,
          subscriptionPlan: SubscriptionPlan.FREE,
          subscriptionStatus: SubscriptionStatus.FREE,
          subscriptionCycle: null,
          subscriptionCurrentPeriodEnd: null,
          subscriptionUpdatedAt: null,
        },
      ],
    });

    const result = await setManualSubscription({
      db: mock.db,
      userId: "u_student_1",
      actorId: "admin_1",
      ipAddress: "127.0.0.1",
      action: "GRANT",
      plan: "PRO",
      duration: "30d",
      reason: "Early access trial",
      now,
    });

    assert.equal(result.plan, SubscriptionPlan.PRO);
    assert.equal(result.status, SubscriptionStatus.ACTIVE);
    assert.equal(result.provider, SubscriptionProvider.MANUAL);
    assert.equal(result.manual.isActive, true);
    assert.equal(mock.billing.length, 1);
    assert.equal(
      mock.billing[0]?.externalSubscriptionId,
      getManualSubscriptionExternalId("u_student_1")
    );
    assert.equal(mock.users[0]?.subscriptionPlan, SubscriptionPlan.PRO);
    assert.equal(
      mock.users[0]?.subscriptionProvider,
      SubscriptionProvider.MANUAL
    );

    // Audit log recorded
    assert.equal(mock.logs.length, 1);
    assert.equal(mock.logs[0]?.eventType, "ADMIN_ACTION");
    assert.equal(mock.logs[0]?.source, "panel");
    assert.equal(mock.logs[0]?.userId, "admin_1");
    assert.equal(mock.logs[0]?.targetId, "u_student_1");
    assert.equal(
      (mock.logs[0]?.metadata as Record<string, unknown>)?.reason,
      "Early access trial"
    );
  });

  it("REVOKE restores active natural Stripe subscription without deleting it", async () => {
    const stripeEnd = addManualSubscriptionDays(now, 25);
    const manualEnd = addManualSubscriptionDays(now, 90);
    const mock = createMockDb({
      users: [
        {
          id: "u_kol_1",
          email: "kol@creator.io",
          subscriptionProvider: SubscriptionProvider.MANUAL,
          subscriptionPlan: SubscriptionPlan.PRO_PLUS,
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          subscriptionCycle: SubscriptionCycle.MANUAL,
          subscriptionCurrentPeriodEnd: manualEnd,
          subscriptionUpdatedAt: now,
        },
      ],
      billing: [
        {
          id: "sub_manual_1",
          userId: "u_kol_1",
          provider: SubscriptionProvider.MANUAL,
          externalCustomerId: null,
          externalSubscriptionId: getManualSubscriptionExternalId("u_kol_1"),
          plan: SubscriptionPlan.PRO_PLUS,
          cycle: SubscriptionCycle.MANUAL,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: manualEnd,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: "sub_stripe_1",
          userId: "u_kol_1",
          provider: SubscriptionProvider.STRIPE,
          externalCustomerId: "cus_123",
          externalSubscriptionId: "sub_123",
          plan: SubscriptionPlan.PRO,
          cycle: SubscriptionCycle.MONTHLY,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: stripeEnd,
          createdAt: now,
          updatedAt: now,
        },
      ],
    });

    const result = await setManualSubscription({
      db: mock.db,
      userId: "u_kol_1",
      actorId: "admin_1",
      action: "REVOKE",
      reason: "Partnership ended",
      now,
    });

    assert.equal(result.plan, SubscriptionPlan.PRO);
    assert.equal(result.status, SubscriptionStatus.ACTIVE);
    assert.equal(result.provider, SubscriptionProvider.STRIPE);
    assert.equal(result.manual.isActive, false);
    assert.equal(mock.users[0]?.subscriptionPlan, SubscriptionPlan.PRO);
    assert.equal(
      mock.users[0]?.subscriptionProvider,
      SubscriptionProvider.STRIPE
    );
    assert.equal(mock.logs.length, 1);
    assert.equal(
      (mock.logs[0]?.metadata as Record<string, unknown>)?.action,
      "subscription.manual_revoke"
    );
  });

  it("REVOKE falls back to FREE when user has no natural subscription", async () => {
    const manualEnd = addManualSubscriptionDays(now, 7);
    const mock = createMockDb({
      users: [
        {
          id: "u_trial_1",
          email: "trial@uni.edu",
          subscriptionProvider: SubscriptionProvider.MANUAL,
          subscriptionPlan: SubscriptionPlan.PRO,
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          subscriptionCycle: SubscriptionCycle.MANUAL,
          subscriptionCurrentPeriodEnd: manualEnd,
          subscriptionUpdatedAt: now,
        },
      ],
      billing: [
        {
          id: "sub_manual_2",
          userId: "u_trial_1",
          provider: SubscriptionProvider.MANUAL,
          externalCustomerId: null,
          externalSubscriptionId: getManualSubscriptionExternalId("u_trial_1"),
          plan: SubscriptionPlan.PRO,
          cycle: SubscriptionCycle.MANUAL,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: manualEnd,
          createdAt: now,
          updatedAt: now,
        },
      ],
    });

    const result = await setManualSubscription({
      db: mock.db,
      userId: "u_trial_1",
      actorId: "admin_1",
      action: "REVOKE",
      reason: "End trial early",
      now,
    });

    assert.equal(result.plan, SubscriptionPlan.FREE);
    assert.equal(result.status, SubscriptionStatus.FREE);
    assert.equal(result.provider, null);
    assert.equal(mock.users[0]?.subscriptionPlan, SubscriptionPlan.FREE);
    assert.equal(mock.users[0]?.subscriptionProvider, null);
  });
});
