import assert from "node:assert/strict";
import { it, type TestContext } from "node:test";
import { UserRole } from "@actnow/common";
import { user } from "@actnow/db/schema/auth";
import { billingSubscriptions } from "@actnow/db/schema/billing";
import { eventLogs } from "@actnow/db/schema/events";
import { feedbacks } from "@actnow/db/schema/feedback";
import { posts } from "@actnow/db/schema/posts";
import { referralAttributions } from "@actnow/db/schema/referrals";
import { createTestDatabase } from "@actnow/db/testing";
import { call } from "@orpc/server";
import type { Context } from "../../context";
import { logsPanelRouter as logs } from "./logs";
import { statRouter as stat } from "./stat";
import { toolsPanelRouter as tools } from "./tools";

async function setup(t: TestContext) {
  const { db, dispose } = await createTestDatabase();
  t.after(dispose);
  const account = {
    id: "admin",
    name: "Admin",
    email: "admin@example.com",
    role: UserRole.ADMIN,
  };
  await db.insert(user).values(account);
  const context = { db, session: { user: account } } as Context;
  return { context, db };
}

it("aggregates posts, referrals, effective subscriptions, trends and recent events on D1", async (t) => {
  const { context, db } = await setup(t);
  const previous = new Date(Date.now() - 120 * 86_400_000);
  await db.insert(user).values({
    id: "old",
    name: "Old",
    email: "old@example.com",
    createdAt: previous,
  });
  await db.insert(billingSubscriptions).values([
    {
      id: "trial",
      userId: "admin",
      provider: "stripe",
      status: "TRIALING",
      plan: "PRO",
    },
    {
      id: "grant",
      userId: "admin",
      provider: "manual",
      status: "ACTIVE",
      plan: "PRO_PLUS",
    },
    {
      id: "expired",
      userId: "old",
      provider: "manual",
      status: "ACTIVE",
      plan: "PRO_PLUS",
      currentPeriodEnd: previous,
      createdAt: previous,
    },
  ]);
  const post = { createdById: "admin", title: "Example", comment: "" };
  await db.insert(posts).values([
    { ...post, id: "live", status: "published" },
    { ...post, id: "draft", status: "draft", createdAt: previous },
    { ...post, id: "deleted", status: "published", deletedAt: new Date() },
  ]);
  await db.insert(eventLogs).values({
    id: "error",
    source: "webhook",
    severity: "error",
    eventType: "SYSTEM_ERROR",
  });
  await db
    .insert(feedbacks)
    .values({ id: "feedback", title: "Feedback", createdById: "admin" });
  await db.insert(referralAttributions).values({
    id: "ref",
    code: "ref",
    userId: "admin",
    convertedAt: new Date(),
    totalRevenueCents: 1200,
    commissionCents: 100,
  });
  const data = await call(stat.getDashboardStats, undefined, { context });
  assert.equal(data.users.total, 2);
  assert.equal(data.posts.total, 2);
  assert.equal(data.posts.published, 1);
  assert.equal(data.posts.draft, 1);
  assert.equal(data.posts.currentMonth, 1);
  assert.equal(data.subscribers.total, 1);
  assert.equal(data.subscribers.proPlus, 1);
  assert.equal(data.feedback.pending, 1);
  assert.equal(data.alerts.errors24h, 1);
  assert.equal(data.referrals.convertedUsers, 1);
  assert.equal(data.referrals.totalRevenueCents, 1200);
  const trends = await call(
    stat.getDashboardTrends,
    { period: "7d" },
    { context }
  );
  assert.equal(trends.userGrowth.items.length, 7);
  assert.equal(trends.userGrowth.totalNew, 1);
  assert.equal(trends.userGrowth.currentTotal, 2);
  assert.equal(trends.subscriptionGrowth.totalNew, 2);
  const activity = await call(
    stat.getDashboardDistributions,
    { period: "7d" },
    { context }
  );
  assert.deepEqual(activity.languages, [{ language: "en", users: 1 }]);
  assert.equal(activity.recentActivities[0]?.id, "error");
  const health = await call(tools.runHealthCheck, undefined, { context });
  assert.deepEqual(health.content, { published: 1, missing: 1 });
  assert.equal(health.errors24h, 1);
});

it("aligns timeline buckets, searches, CSV, scoped cleanup and deletion audits", async (t) => {
  const { context, db } = await setup(t);
  const dateFrom = new Date("2020-01-01T00:00:00Z");
  const dateTo = new Date("2020-01-01T02:00:00Z");
  const event = {
    userId: "admin",
    eventType: "USER_SIGNED_IN" as const,
    source: "api" as const,
  };
  await db.insert(eventLogs).values([
    {
      ...event,
      id: "first",
      severity: "warning",
      createdAt: dateFrom,
      summary: '=1+1,"quoted"',
      metadata: { request: { requestId: "req1" } },
    },
    {
      ...event,
      id: "second",
      severity: "error",
      createdAt: new Date("2020-01-01T01:00:00Z"),
    },
    {
      ...event,
      id: "last",
      severity: "warning",
      source: "web",
      createdAt: dateTo,
    },
    { ...event, id: "today", severity: "warning" },
  ]);
  const timeline = await call(logs.timeline, { dateFrom, dateTo }, { context });
  assert.equal(timeline.total, 3);
  assert.equal(timeline.items.length, 2);
  for (const item of timeline.items) {
    const page = await call(
      logs.listEvents,
      { rangeFrom: item.start, rangeTo: item.end },
      { context }
    );
    assert.equal(page.total, item.info + item.warning + item.error);
  }
  const filters = {
    source: "api" as const,
    severity: "warning" as const,
    search: "ADMIN@example.com",
    dateFrom,
    dateTo,
  };
  const page = await call(logs.listEvents, filters, { context });
  assert.equal(page.total, 1);
  assert.equal(page.items[0]?.requestId, "req1");
  const csv = await call(logs.exportEventsCsv, filters, { context });
  assert.equal(csv.count, 1);
  assert.ok(csv.csv.includes(`"'=1+1,""quoted"""`));
  const cleanup = {
    olderThanDays: 30,
    sources: ["api" as const],
    severities: ["warning" as const],
  };
  const member = {
    ...context,
    session: { user: { id: "admin", role: UserRole.USER } },
  } as Context;
  await assert.rejects(call(logs.cleanupEvents, cleanup, { context: member }), {
    code: "FORBIDDEN",
  });
  const result = await call(logs.cleanupEvents, cleanup, { context });
  assert.equal(result.deletedCount, 1);
  const kept = await call(
    logs.listEvents,
    { eventType: "USER_SIGNED_IN" },
    { context }
  );
  assert.deepEqual(
    kept.items.map((row) => row.id),
    ["today", "last", "second"]
  );
  const deletion = await call(
    logs.deleteEvents,
    { ids: ["last", "last", "missing"] },
    { context }
  );
  assert.equal(deletion.deletedCount, 1);
  const audit = await call(
    logs.listEvents,
    { eventType: "ADMIN_ACTION" },
    { context }
  );
  assert.equal(audit.total, 2);
  assert.ok(
    audit.items.every(
      (row) => row.userId === "admin" && row.metadata?.deletedCount === 1
    )
  );
});
