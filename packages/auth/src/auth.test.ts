import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { runWithRuntimeEnv } from "@actnow/common/runtime-env";
import { eq } from "@actnow/db";
import { user } from "@actnow/db/schema/auth";
import { createTestDatabase } from "@actnow/db/testing";
import { getAppBaseUrl, getTrustedOrigins } from "./env";
import { getActiveSession, getAuth } from "./index";
import type { CloudflareRequest } from "./session-tracking";

it("accepts multiple web origins and uses just one for email links", () => {
  runWithRuntimeEnv(
    { CORS_ORIGIN: " https://actnow.dev/, , http://localhost:3002 " },
    () => {
      assert.deepEqual(getTrustedOrigins(), [
        "https://actnow.dev",
        "http://localhost:3002",
      ]);
      assert.equal(getAppBaseUrl(), "https://actnow.dev");
    }
  );
});

it("persists signup, login and Cloudflare metadata and enforces account bans", async (t) => {
  const { db, database, dispose } = await createTestDatabase();
  t.after(dispose);
  const origin = "https://actnow.dev";
  await runWithRuntimeEnv(
    {
      DB: database,
      BETTER_AUTH_URL: origin,
      BETTER_AUTH_SECRET: randomUUID(),
    },
    async () => {
      const auth = getAuth();
      const email = "test@example.com";
      const signIn = async () => {
        // Better Auth's server-only OTP factory keeps this test fully offline.
        const otp = await auth.api.createVerificationOTP({
          body: { email, type: "sign-in" },
        });
        const request = new Request(`${origin}/api/auth/sign-in/email-otp`, {
          method: "POST",
          headers: {
            origin,
            "content-type": "application/json",
            "accept-language": "ja-JP",
            "cf-connecting-ip": "203.0.113.42",
            "user-agent": "Actnow Test",
          },
          body: JSON.stringify({ email, otp }),
        }) as CloudflareRequest;
        request.cf = { country: "JP", city: "Tokyo" };
        return auth.handler(request);
      };
      const response = await signIn();
      assert.equal(response.status, 200);
      const account = await db.query.user.findFirst();
      assert.ok(account);
      assert.equal(account.primaryLanguage, "ja");
      assert.equal(account.role, "USER");
      assert.equal(account.lastLoginProvider, "email-otp");
      assert.equal(account.lastLoginIp, "203.0.113.42");
      assert.equal(account.lastLoginUserAgent, "Actnow Test");
      assert.ok(account.lastLoginAt);
      const session = await db.query.session.findFirst();
      assert.ok(session?.ipInfo);
      assert.deepEqual(JSON.parse(session.ipInfo), {
        source: "cloudflare",
        countryCode: "JP",
        city: "Tokyo",
      });
      assert.equal(account.lastLoginIpInfo, session.ipInfo);
      const events = await db.query.eventLogs.findMany();
      assert.deepEqual(events.map((row) => row.eventType).sort(), [
        "USER_SIGNED_IN",
        "USER_SIGNED_UP",
      ]);
      for (const event of events) {
        assert.equal(event.userId, account.id);
        assert.equal(event.ipAddress, session.ipAddress);
        assert.deepEqual(event.metadata, { provider: "email-otp" });
      }
      const headers = new Headers({
        cookie: response.headers
          .getSetCookie()
          .map((value) => value.split(";")[0])
          .join("; "),
      });
      assert.equal(
        (await getActiveSession(headers)).response?.user.id,
        account.id
      );
      await db
        .update(user)
        .set({ role: "ADMIN" })
        .where(eq(user.id, account.id));
      assert.equal(
        (await getActiveSession(headers)).response?.user.role,
        "ADMIN"
      );
      await db
        .update(user)
        .set({ banned: true })
        .where(eq(user.id, account.id));
      assert.equal((await getActiveSession(headers)).response, null);
      assert.equal((await signIn()).status, 403);
      assert.equal((await db.query.eventLogs.findMany()).length, 2);
      await db
        .update(user)
        .set({ banExpires: new Date(0) })
        .where(eq(user.id, account.id));
      assert.equal((await signIn()).status, 200);
      assert.equal((await db.query.eventLogs.findMany()).length, 3);
    }
  );
});

it("accepts native sign-in from the configured Expo scheme and records its device language", async (t) => {
  const { db, database, dispose } = await createTestDatabase();
  t.after(dispose);
  const origin = "https://mobile.example.com";
  await runWithRuntimeEnv(
    {
      DB: database,
      BETTER_AUTH_URL: origin,
      BETTER_AUTH_SECRET: randomUUID(),
      MOBILE_APP_SCHEME: "starter",
    },
    async () => {
      const email = "expo@example.com";
      const auth = getAuth();
      const otp = await auth.api.createVerificationOTP({
        body: { email, type: "sign-in" },
      });
      const response = await auth.handler(
        new Request(`${origin}/api/auth/sign-in/email-otp`, {
          method: "POST",
          headers: {
            "expo-origin": "starter://",
            "accept-language": "zh-CN",
            "content-type": "application/json",
            "user-agent": "ActnowMobile/1.0 (ios)",
          },
          body: JSON.stringify({ email, otp }),
        })
      );
      assert.equal(response.status, 200);
      assert.ok(response.headers.has("set-cookie"));
      const account = await db.query.user.findFirst();
      assert.equal(account?.primaryLanguage, "zh");
      assert.equal(account?.lastLoginProvider, "email-otp");
      assert.equal(account?.lastLoginUserAgent, "ActnowMobile/1.0 (ios)");
    }
  );
});
