import assert from "node:assert/strict";
import { it, type TestContext } from "node:test";
import { session, user } from "@actnow/db/schema/auth";
import { eventLogs } from "@actnow/db/schema/events";
import { createTestDatabase } from "@actnow/db/testing";
import { call } from "@orpc/server";
import type { Context } from "../../context";
import { userRouter } from "../../routers/panel/user";

async function setup(t: TestContext) {
  const { db, dispose } = await createTestDatabase();
  t.after(dispose);
  const actor = {
    id: "admin",
    name: "Admin",
    email: "admin@example.com",
    role: "ADMIN",
  };
  await db.insert(user).values(actor);
  const context = {
    db,
    session: { user: actor },
    clientIp: "192.0.2.1",
  } as Context;
  return { db, context };
}

it("restricts user administration to admins and audits successful mutations without credentials", async (t) => {
  const { db, context } = await setup(t);
  const member = {
    name: "Member",
    email: "member@example.com",
    password: "Sample-password-123",
  };
  const ordinary = {
    ...context,
    session: { user: { id: "member", role: "USER" } },
  } as Context;
  await assert.rejects(call(userRouter.create, member, { context: ordinary }), {
    code: "FORBIDDEN",
  });
  await assert.rejects(
    call(userRouter.list, {}, { context: { ...context, session: null } }),
    { code: "UNAUTHORIZED" }
  );
  await assert.rejects(call(userRouter.delete, { id: "admin" }, { context }), {
    code: "FORBIDDEN",
  });
  const { id } = await call(userRouter.create, member, { context });
  const updated = await call(
    userRouter.update,
    { id, role: "ADMIN" },
    { context }
  );
  assert.equal(updated.role, "ADMIN");
  await call(userRouter.update, { id, role: "USER" }, { context });
  const grant = {
    userId: id,
    action: "GRANT",
    plan: "PRO",
    duration: "7d",
    reason: "Trial",
  } as const;
  await assert.rejects(
    call(userRouter.setManualSubscription, grant, { context: ordinary }),
    { code: "FORBIDDEN" }
  );
  const first = await call(userRouter.setManualSubscription, grant, {
    context,
  });
  const extended = await call(userRouter.setManualSubscription, grant, {
    context,
  });
  assert.ok(first.periodEnd);
  assert.equal(
    extended.periodEnd?.getTime(),
    first.periodEnd.getTime() + 7 * 86400000
  );
  const revoked = await call(
    userRouter.setManualSubscription,
    { userId: id, action: "REVOKE", reason: "End trial" },
    { context }
  );
  assert.equal(revoked.plan, "FREE");
  await call(userRouter.ban, { id, reason: "Review" }, { context });
  await call(userRouter.unban, { id }, { context });
  await call(userRouter.delete, { id }, { context });
  await db
    .insert(user)
    .values({ id: "other", name: "Other", email: "other@example.com" });
  const result = await call(
    userRouter.batchDelete,
    { ids: ["admin", "other"] },
    { context }
  );
  assert.deepEqual(result, { success: true, deletedCount: 1, skippedCount: 1 });

  const logs = await db.select().from(eventLogs);
  assert.ok(
    logs.every(
      (log) =>
        log.eventType === "ADMIN_ACTION" &&
        log.source === "panel" &&
        log.userId === "admin" &&
        log.ipAddress === context.clientIp
    )
  );
  assert.ok(!JSON.stringify(logs).includes(member.password));
  assert.deepEqual(
    logs
      .filter((log) => log.targetId === id)
      .map((log) => log.metadata?.action)
      .sort(),
    [
      "user.create",
      "user.update",
      "user.update",
      "subscription.manual_grant",
      "subscription.manual_grant",
      "subscription.manual_revoke",
      "user.ban",
      "user.unban",
      "user.delete",
    ].sort()
  );
  assert.deepEqual(
    logs.find((log) => log.metadata?.action === "user.batch_delete")?.metadata
      ?.deletedIds,
    ["other"]
  );
  assert.equal(logs.length, 10);
});

it("lists the latest user sign-in, ignores impersonation, and retains the saved snapshot after a ban", async (t) => {
  const { db, context } = await setup(t);
  const id = "member";
  await db.insert(user).values({
    id,
    name: "Ada",
    email: "ada@example.com",
    lastLoginAt: new Date(1000),
    lastLoginIp: "192.0.2.2",
    lastLoginProvider: "google",
  });
  const base = {
    userId: id,
    expiresAt: new Date(Date.now() + 60000),
    createdAt: new Date(2000),
  };
  await db.insert(session).values([
    {
      ...base,
      id: "one",
      token: "one",
      updatedAt: new Date(2000),
      ipAddress: "192.0.2.3",
    },
    {
      ...base,
      id: "two",
      token: "two",
      updatedAt: new Date(3000),
      ipAddress: "192.0.2.4",
      ipInfo: JSON.stringify({ source: "cloudflare", countryCode: "US" }),
    },
    {
      ...base,
      id: "three",
      token: "three",
      updatedAt: new Date(4000),
      ipAddress: "192.0.2.5",
      impersonatedBy: "admin",
    },
  ]);
  const page = await call(
    userRouter.list,
    { search: "ADa", role: "USER", page: 1, limit: 10 },
    { context }
  );
  assert.equal(page.total, 1);
  assert.equal(page.items[0]?.lastLoginIp, "192.0.2.4");
  assert.equal(page.items[0]?.lastLoginCountryCode, "US");
  assert.equal(page.items[0]?.lastSignedIn?.getTime(), 3000);
  const detail = await call(userRouter.getById, { id }, { context });
  assert.equal(detail.sessions.length, 2);
  assert.equal(detail.sessions[0]?.ipInfo?.countryCode, "US");
  assert.equal(detail.lastLoginIp, page.items[0]?.lastLoginIp);
  await call(userRouter.ban, { id, reason: "Review" }, { context });
  const banned = await call(userRouter.getById, { id }, { context });
  assert.equal(banned.banned, true);
  assert.equal(banned.sessions.length, 0);
  assert.equal(banned.lastLoginIp, "192.0.2.2");
  assert.equal(banned.lastLoginProvider, "google");
});
