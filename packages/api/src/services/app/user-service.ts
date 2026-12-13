import { getSnapshotFromBillingSubscriptions } from "@actnow/auth/subscription-snapshot";
import {
  DEFAULT_PRIMARY_LANGUAGE,
  normalizeUserLocale,
  type PrimaryLanguageCode,
  type SocialLink,
} from "@actnow/common";
import { and, desc, eq, isNull, lte, ne, or } from "@actnow/db";
import { account, session, user } from "@actnow/db/schema/auth";
import { feedbacks } from "@actnow/db/schema/feedback";
import { billingSubscriptions } from "@actnow/db/schema/billing";
import { posts } from "@actnow/db/schema/posts";
import { ORPCError } from "@orpc/server";
import type {
  ApiDb,
  AppContext,
  ProtectedAppContext,
} from "../../lib/context-types";
import { combineFilters, generateId, hashPassword } from "../../lib/utils";
import { buildProfileUpdateData } from "./user-shared";

type PublicProfilePostRow = {
  post: {
    id: string;
    title: string;
    description: string;
    cover: string | null;
    content: string;
    status: "draft" | "published";
    publishedAt: Date | null;
    createdAt: Date;
    createdById: string;
  };
  author: {
    id: string | null;
    name: string | null;
    image: string | null;
  } | null;
};

type PublicProfileOutput = {
  user: {
    id: string;
    name: string;
    image: string | null;
    bio: string | null;
    socialLinks: SocialLink[];
    createdAt: Date;
  };
  posts: PublicProfilePostRow[];
};

type CurrentProfileOutput = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: string | null;
  bio: string | null;
  socialLinks: SocialLink[];
  primaryLanguage: PrimaryLanguageCode;
  subscriptionProvider: string | null;
  subscriptionPlan: string;
  subscriptionStatus: string;
  subscriptionCycle: string | null;
  subscriptionCurrentPeriodEnd: Date | null;
  subscriptionUpdatedAt: Date | null;
  createdAt: Date;
  hasCredential: boolean;
  subscription: {
    provider: string | null;
    plan: string;
    status: string;
    cycle: string | null;
    periodEnd: Date | null;
    updatedAt: Date | null;
  };
} | null;

type SessionItem = {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
  isCurrent: boolean;
};

type LinkedAccountItem = {
  id: string;
  providerId: string;
  accountId: string;
  createdAt: Date;
};

type UserRecord = typeof user.$inferSelect;

type BillingCustomerSummary = {
  id: string;
  email: string;
};

type BillingSubscriptionSummary = {
  provider: string | null;
  plan: string;
  status: string;
  cycle: string | null;
  periodEnd: Date | null;
  updatedAt: Date;
};

type BillingSyncResult = {
  customerId: string;
  subscription: BillingSubscriptionSummary;
};

type EditableProfile = Pick<
  UserRecord,
  "id" | "name" | "email" | "image" | "bio" | "socialLinks"
>;

type MutationSuccess = { success: true };

type DeletedCountResult = { deletedCount: number };

type UpdatePrimaryLanguageResult = {
  primaryLanguage: PrimaryLanguageCode;
};

export async function getPublicProfileService(
  context: AppContext,
  input: { id: string }
): Promise<PublicProfileOutput> {
  const { db } = context;
  const isOwner = context.session?.user?.id === input.id;

  const profile = await db.query.user.findFirst({
    where: eq(user.id, input.id),
    columns: {
      id: true,
      name: true,
      image: true,
      bio: true,
      socialLinks: true,
      createdAt: true,
    },
  });

  if (!profile) {
    throw new ORPCError("NOT_FOUND", { message: "User not found" });
  }

  const postRows = (await db
    .select({
      post: {
        id: posts.id,
        title: posts.title,
        description: posts.description,
        cover: posts.cover,
        content: posts.content,
        status: posts.status,
        publishedAt: posts.publishedAt,
        createdAt: posts.createdAt,
        createdById: posts.createdById,
      },
      author: { id: user.id, name: user.name, image: user.image },
    })
    .from(posts)
    .leftJoin(user, eq(posts.createdById, user.id))
    .where(
      combineFilters([
        eq(posts.createdById, input.id),
        isOwner ? undefined : eq(posts.status, "published"),
        isNull(posts.deletedAt),
      ])
    )
    .orderBy(desc(posts.createdAt))) as PublicProfilePostRow[];

  return { user: profile, posts: postRows };
}

export async function getCurrentProfileService(
  context: ProtectedAppContext
): Promise<CurrentProfileOutput> {
  const userId = context.session.user.id;
  const { db } = context;

  const profile = await db.query.user.findFirst({
    where: eq(user.id, userId),
    columns: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      image: true,
      role: true,
      bio: true,
      socialLinks: true,
      primaryLanguage: true,
      subscriptionProvider: true,
      subscriptionPlan: true,
      subscriptionStatus: true,
      subscriptionCycle: true,
      subscriptionCurrentPeriodEnd: true,
      subscriptionUpdatedAt: true,
      createdAt: true,
    },
  });

  const credentialAccount = await db.query.account.findFirst({
    where: and(
      eq(account.userId, userId),
      eq(account.providerId, "credential")
    ),
    columns: { id: true },
  });

  if (!profile) {
    return null;
  }

  return {
    ...profile,
    primaryLanguage:
      normalizeUserLocale(profile.primaryLanguage) ?? DEFAULT_PRIMARY_LANGUAGE,
    hasCredential: !!credentialAccount,
    subscription: {
      provider: profile.subscriptionProvider,
      plan: profile.subscriptionPlan,
      status: profile.subscriptionStatus,
      cycle: profile.subscriptionCycle,
      periodEnd: profile.subscriptionCurrentPeriodEnd,
      updatedAt: profile.subscriptionUpdatedAt,
    },
  };
}

async function getBillingUserOrThrow(db: ApiDb, userId: string) {
  const currentUser = await db.query.user.findFirst({
    where: eq(user.id, userId),
    columns: {
      id: true,
      email: true,
      stripeCustomerId: true,
      revenueCatAppUserId: true,
      subscriptionProvider: true,
      subscriptionPlan: true,
      subscriptionStatus: true,
      subscriptionCycle: true,
      subscriptionCurrentPeriodEnd: true,
      subscriptionUpdatedAt: true,
    },
  });

  if (!currentUser?.email) {
    throw new ORPCError("BAD_REQUEST", {
      message: "User email is required for billing",
    });
  }

  return currentUser;
}

export async function ensureBillingCustomerService(
  context: ProtectedAppContext
): Promise<BillingCustomerSummary> {
  const userId = context.session.user.id;
  const { db } = context;
  const currentUser = await getBillingUserOrThrow(db, userId);

  if (!currentUser.revenueCatAppUserId) {
    await db
      .update(user)
      .set({
        revenueCatAppUserId: currentUser.id,
        updatedAt: new Date(),
      })
      .where(and(eq(user.id, userId), isNull(user.revenueCatAppUserId)));
  }

  return {
    id: currentUser.stripeCustomerId ?? currentUser.id,
    email: currentUser.email,
  };
}

export async function syncBillingSnapshotService(
  context: ProtectedAppContext
): Promise<BillingSyncResult> {
  const userId = context.session.user.id;
  const { db } = context;
  const currentUser = await getBillingUserOrThrow(db, userId);

  const records = await db
    .select({
      provider: billingSubscriptions.provider,
      plan: billingSubscriptions.plan,
      status: billingSubscriptions.status,
      cycle: billingSubscriptions.cycle,
      currentPeriodEnd: billingSubscriptions.currentPeriodEnd,
      externalCustomerId: billingSubscriptions.externalCustomerId,
      updatedAt: billingSubscriptions.updatedAt,
    })
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, userId))
    .orderBy(desc(billingSubscriptions.updatedAt));

  // Pre-migration accounts may have a valid snapshot but no ledger entries.
  const snapshot = getSnapshotFromBillingSubscriptions(
    records.length
      ? records
      : [
          {
            provider: currentUser.subscriptionProvider,
            plan: currentUser.subscriptionPlan,
            status: currentUser.subscriptionStatus,
            cycle: currentUser.subscriptionCycle,
            currentPeriodEnd: currentUser.subscriptionCurrentPeriodEnd,
          },
        ]
  );
  const updatedAt =
    records[0]?.updatedAt ?? currentUser.subscriptionUpdatedAt ?? new Date();
  if (records.length) {
    await db
      .update(user)
      .set({
        subscriptionProvider: snapshot.provider ?? null,
        subscriptionPlan: snapshot.plan,
        subscriptionStatus: snapshot.status,
        subscriptionCycle: snapshot.cycle,
        subscriptionCurrentPeriodEnd: snapshot.currentPeriodEnd,
        subscriptionUpdatedAt: updatedAt,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(user.id, userId),
          or(
            isNull(user.subscriptionUpdatedAt),
            lte(user.subscriptionUpdatedAt, updatedAt)
          )
        )
      );
  }

  const customerId =
    currentUser.stripeCustomerId ??
    records.find((r) => r.externalCustomerId)?.externalCustomerId ??
    currentUser.id;

  return {
    customerId,
    subscription: {
      provider: snapshot.provider ?? null,
      plan: snapshot.plan,
      status: snapshot.status,
      cycle: snapshot.cycle,
      periodEnd: snapshot.currentPeriodEnd,
      updatedAt,
    },
  };
}

export async function updateProfileService(
  context: ProtectedAppContext,
  input: {
    name?: string;
    image?: string | null;
    bio?: string;
    socialLinks?: SocialLink[];
  }
): Promise<EditableProfile | null> {
  const userId = context.session.user.id;
  const { db } = context;

  const updateData = buildProfileUpdateData(input);
  if (Object.keys(updateData).length === 0) {
    return (
      (await db.query.user.findFirst({
        where: eq(user.id, userId),
        columns: {
          id: true,
          name: true,
          email: true,
          image: true,
          bio: true,
          socialLinks: true,
        },
      })) ?? null
    );
  }

  const [updated] = await db
    .update(user)
    .set(updateData)
    .where(eq(user.id, userId))
    .returning({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      bio: user.bio,
      socialLinks: user.socialLinks,
    });

  return updated ?? null;
}

export async function updatePrimaryLanguageService(
  context: ProtectedAppContext,
  input: { language: string } | string
): Promise<UpdatePrimaryLanguageResult> {
  const rawLanguage = typeof input === "string" ? input : input.language;
  const normalized = normalizeUserLocale(rawLanguage);
  if (!normalized) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Unsupported language",
    });
  }

  const userId = context.session.user.id;
  const { db } = context;

  await db
    .update(user)
    .set({
      primaryLanguage: normalized,
      updatedAt: new Date(),
    })
    .where(eq(user.id, userId));

  return { primaryLanguage: normalized };
}

export async function getUserSessionsService(
  context: ProtectedAppContext
): Promise<SessionItem[]> {
  const userId = context.session.user.id;
  const { db } = context;

  const sessions = await db.query.session.findMany({
    where: eq(session.userId, userId),
    orderBy: (sessionTable, { desc: descOrder }) => [
      descOrder(sessionTable.createdAt),
    ],
    columns: {
      id: true,
      token: false,
      ipAddress: true,
      userAgent: true,
      createdAt: true,
      expiresAt: true,
    },
    limit: 5,
  });

  const currentSessionId = context.session.session.id;
  return sessions.map((currentSession) => ({
    ...currentSession,
    isCurrent: currentSession.id === currentSessionId,
  }));
}

export async function getLinkedAccountsService(
  context: ProtectedAppContext
): Promise<LinkedAccountItem[]> {
  const userId = context.session.user.id;
  const { db } = context;
  return db.query.account.findMany({
    where: eq(account.userId, userId),
    columns: {
      id: true,
      providerId: true,
      accountId: true,
      createdAt: true,
    },
  });
}

export async function revokeSessionService(
  context: ProtectedAppContext,
  input: { sessionId: string }
): Promise<MutationSuccess> {
  const userId = context.session.user.id;
  const currentSessionId = context.session.session.id;
  const { db } = context;

  if (input.sessionId === currentSessionId) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Cannot revoke current session",
    });
  }

  const result = await db
    .delete(session)
    .where(
      and(
        eq(session.id, input.sessionId),
        eq(session.userId, userId),
        ne(session.id, currentSessionId)
      )
    )
    .returning({ id: session.id });

  if (result.length === 0) {
    throw new ORPCError("NOT_FOUND", {
      message: "Session not found",
    });
  }

  return { success: true };
}

export async function deleteAllUserFeedbackService(
  context: ProtectedAppContext
): Promise<DeletedCountResult> {
  const userId = context.session.user.id;
  const { db } = context;
  const result = await db
    .update(feedbacks)
    .set({ deletedAt: new Date() })
    .where(and(eq(feedbacks.createdById, userId), isNull(feedbacks.deletedAt)))
    .returning({ id: feedbacks.id });

  return { deletedCount: result.length };
}

export async function setPasswordService(
  context: ProtectedAppContext,
  input: { newPassword: string }
): Promise<MutationSuccess> {
  const userId = context.session.user.id;
  const { db } = context;

  const existingCredential = await db.query.account.findFirst({
    where: and(
      eq(account.userId, userId),
      eq(account.providerId, "credential")
    ),
    columns: { id: true },
  });

  if (existingCredential) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Password already set. Use change password instead.",
    });
  }

  const hashedPassword = await hashPassword(input.newPassword);
  await db.insert(account).values({
    id: generateId(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: hashedPassword,
  });

  return { success: true };
}
