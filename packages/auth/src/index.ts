import { site } from "@actnow/common";
import { getEnvValue, getRuntimeEnv } from "@actnow/common/runtime-env";
import { createDb } from "@actnow/db";
import { recordEventLog } from "@actnow/db/event-logger";
import * as schema from "@actnow/db/schema/auth";
import { feedbacks } from "@actnow/db/schema/feedback";
import { postLikes, posts } from "@actnow/db/schema/posts";
import { type BetterAuthOptions, betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { desc, eq } from "drizzle-orm";
import { getAppBaseUrl, getMobileOrigin, getTrustedOrigins } from "./env";
import { createAuthPlugins } from "./plugins";
import {
  extractClientIpAddress,
  getCloudflareSessionIpInfo,
  inferLoginProviderFromContext,
} from "./session-tracking";
import {
  DEFAULT_PRIMARY_LANGUAGE,
  rememberSignupLanguage,
  takeSignupLanguage,
} from "./signup-language";

type AuthEnvKey =
  | "BETTER_AUTH_URL"
  | "BETTER_AUTH_SECRET"
  | "GOOGLE_CLIENT_ID"
  | "GOOGLE_CLIENT_SECRET"
  | "GITHUB_CLIENT_ID"
  | "GITHUB_CLIENT_SECRET";

function getAuthEnvValue(key: AuthEnvKey): string {
  return getEnvValue(key);
}

function buildSocialProviders(): BetterAuthOptions["socialProviders"] {
  const providers: NonNullable<BetterAuthOptions["socialProviders"]> = {};

  const googleClientId = getAuthEnvValue("GOOGLE_CLIENT_ID");
  const googleClientSecret = getAuthEnvValue("GOOGLE_CLIENT_SECRET");
  if (googleClientId && googleClientSecret) {
    providers.google = {
      clientId: googleClientId,
      clientSecret: googleClientSecret,
    };
  }

  const githubClientId = getAuthEnvValue("GITHUB_CLIENT_ID");
  const githubClientSecret = getAuthEnvValue("GITHUB_CLIENT_SECRET");
  if (githubClientId && githubClientSecret) {
    providers.github = {
      clientId: githubClientId,
      clientSecret: githubClientSecret,
    };
  }

  return providers;
}

type Auth = ReturnType<typeof createAuth>;

const authCache = new WeakMap<object, Auth>();

export function createAuth() {
  const database = createDb();

  return betterAuth({
    database: drizzleAdapter(database, {
      provider: "sqlite",
      schema,
    }),

    baseURL: getAuthEnvValue("BETTER_AUTH_URL"),
    secret: getAuthEnvValue("BETTER_AUTH_SECRET"),
    trustedOrigins: [...getTrustedOrigins(), getMobileOrigin()],

    advanced: {
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
      },
    },

    hooks: {
      before: createAuthMiddleware(async (context) => {
        await rememberSignupLanguage(
          context.request,
          context.path,
          context.body
        );
      }),
    },

    databaseHooks: {
      user: {
        create: {
          // Include the locale in the initial insert and the first session.
          before: async (newUser, context) => {
            const primaryLanguage = await takeSignupLanguage(context?.request);
            if (!primaryLanguage) return;
            return { data: { ...newUser, primaryLanguage } };
          },
          after: async (createdUser, context) => {
            await recordEventLog(database, {
              eventType: "USER_SIGNED_UP",
              userId: createdUser.id,
              ipAddress: extractClientIpAddress(context?.request),
              summary: "User signed up",
              metadata: {
                provider: inferLoginProviderFromContext(context ?? undefined),
              },
            });
          },
        },
      },
      session: {
        create: {
          before: async (newSession, context) => {
            const ipAddress = extractClientIpAddress(context?.request);
            const ipInfo = getCloudflareSessionIpInfo(context?.request);
            const userAgent =
              newSession.userAgent?.trim() ||
              context?.request?.headers.get("user-agent")?.trim() ||
              undefined;

            return {
              data: {
                ...newSession,
                ipAddress: ipAddress ?? null,
                ...(ipInfo ? { ipInfo: JSON.stringify(ipInfo) } : {}),
                ...(userAgent ? { userAgent } : {}),
              },
            };
          },
          after: async (createdSession, context) => {
            const { userId, ipAddress, userAgent, createdAt } = createdSession;
            const { ipInfo, impersonatedBy } = createdSession as Record<
              string,
              unknown
            >;
            if (impersonatedBy) return;
            let provider = inferLoginProviderFromContext(context ?? undefined);
            try {
              if (!provider) {
                const latestAccount = await database
                  .select({ providerId: schema.account.providerId })
                  .from(schema.account)
                  .where(eq(schema.account.userId, userId))
                  .orderBy(
                    desc(schema.account.updatedAt),
                    desc(schema.account.createdAt)
                  )
                  .limit(1);
                provider = latestAccount[0]?.providerId;
              }

              await database
                .update(schema.user)
                .set({
                  lastLoginAt: createdAt,
                  lastLoginIp: ipAddress || null,
                  lastLoginIpInfo: typeof ipInfo === "string" ? ipInfo : null,
                  lastLoginUserAgent: userAgent || null,
                  lastLoginProvider: provider ?? null,
                })
                .where(eq(schema.user.id, userId));
            } catch (error) {
              console.error("[Auth] Failed to persist last login metadata:", {
                userId,
                error,
              });
            }
            await recordEventLog(database, {
              eventType: "USER_SIGNED_IN",
              userId,
              ipAddress,
              summary: "User signed in",
              metadata: { provider },
            });
          },
        },
      },
    },

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },

    emailVerification: {
      sendVerificationEmail: async ({ user, url, token }) => {
        const [name = user.email] = user.email.split("@");
        const userName = user.name || name;

        const { sendEmail } = await import("@actnow/email");
        const { VerificationEmail } =
          await import("@actnow/email/templates/auth");

        await sendEmail({
          to: user.email,
          subject: `${site.name} | Verify your email`,
          renderData: VerificationEmail({
            name: userName,
            verifyUrl: url,
            verifyCode: token,
            baseUrl: getAppBaseUrl(),
          }),
        });
      },
      sendOnSignUp: false,
      autoSignInAfterVerification: true,
    },

    socialProviders: buildSocialProviders(),

    user: {
      changeEmail: {
        enabled: true,
      },
      additionalFields: {
        role: {
          type: "string",
          defaultValue: "USER",
          input: false,
        },
        stripeCustomerId: {
          type: "string",
          required: false,
          input: false,
        },
        revenueCatAppUserId: {
          type: "string",
          required: false,
          input: false,
        },
        subscriptionProvider: {
          type: "string",
          required: false,
          input: false,
        },
        subscriptionPlan: {
          type: "string",
          defaultValue: "FREE",
          input: false,
        },
        subscriptionStatus: {
          type: "string",
          defaultValue: "FREE",
          input: false,
        },
        subscriptionCycle: {
          type: "string",
          required: false,
          input: false,
        },
        subscriptionCurrentPeriodEnd: {
          type: "date",
          required: false,
          input: false,
        },
        subscriptionUpdatedAt: {
          type: "date",
          required: false,
          input: false,
        },
        primaryLanguage: {
          type: "string",
          defaultValue: DEFAULT_PRIMARY_LANGUAGE,
          input: false,
        },
      },
      modelName: "user",
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          const reqDb = createDb();

          await reqDb.delete(postLikes).where(eq(postLikes.userId, user.id));

          await reqDb
            .update(feedbacks)
            .set({ deletedAt: new Date() })
            .where(eq(feedbacks.createdById, user.id));

          await reqDb
            .update(posts)
            .set({ deletedAt: new Date() })
            .where(eq(posts.createdById, user.id));
        },
      },
    },

    session: {
      expiresIn: 60 * 60 * 24 * 7,
      additionalFields: {
        ipInfo: {
          type: "string",
          returned: false,
          required: false,
          input: false,
        },
      },
      // Read roles and session revocations from D1 on every request.
      cookieCache: { enabled: false },
    },

    account: {
      modelName: "account",
    },

    plugins: createAuthPlugins(),
  });
}

export function getAuth() {
  const env = getRuntimeEnv();
  const cached = authCache.get(env as object);
  if (cached) {
    return cached;
  }

  const auth = createAuth();
  authCache.set(env as object, auth);
  return auth;
}

/** Shared server-side check for bans, including already-issued sessions. */
export async function getActiveSession(headers: Headers) {
  const result = await getAuth().api.getSession({
    headers,
    returnHeaders: true,
  });
  const user = result.response?.user;
  if (user?.banned && (!user.banExpires || user.banExpires > new Date())) {
    return { headers: result.headers, response: null };
  }
  return result;
}

export const auth = new Proxy({} as Auth, {
  get(_target, property, receiver) {
    return Reflect.get(getAuth(), property, receiver);
  },
});

export type { Auth };
