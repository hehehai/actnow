import {
  DEFAULT_PRIMARY_LANGUAGE,
  getUserSourceFromUserAgent,
  UserRole,
  type UserSourceType,
} from "@actnow/common";
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNull,
  recordEventLog,
  type SQL,
} from "@actnow/db";
import {
  account,
  session,
  user,
  type SessionIpInfo,
} from "@actnow/db/schema/auth";
import { billingSubscriptions } from "@actnow/db/schema/billing";
import { postLikes, posts } from "@actnow/db/schema/posts";
import { ORPCError } from "@orpc/server";
import type {
  PanelContext,
  ProtectedAppContext,
} from "../../lib/context-types";
import { parseSessionIpInfo } from "../../lib/session-ip";
import {
  buildPaginationResult,
  combineFilters,
  generateId,
  getCountFromResult,
  getPaginationOffset,
  getSortOrder,
  hashPassword,
} from "../../lib/utils";
import {
  type PanelUserSubscriptionOverview,
  resolveUserSubscriptionOverview,
} from "./manual-subscription-service";
import {
  buildUserListConditions,
  resolveMergedLoginSnapshot,
} from "./user-shared";

type UserFilterItem = {
  id: string;
  name: string;
  email: string;
  image: string | null;
};

type PanelUserListItem = {
  id: string;
  name: string;
  email: string;
  primaryLanguage: string;
  role: string;
  image: string | null;
  banned: boolean | null;
  banReason: string | null;
  createdAt: Date;
  lastSignedIn: Date | null;
  lastLoginIp: string | null;
  lastLoginCountryCode: string | null;
  lastLoginCity: string | null;
  lastLoginSource: UserSourceType;
  lastLoginProvider: string | null;
  authProviders: string[];
  subscription: PanelUserSubscriptionOverview;
};

type PanelUserListResult = {
  items: PanelUserListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type PanelUserDetail = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: string | null;
  banned: boolean | null;
  banReason: string | null;
  banExpires: Date | null;
  primaryLanguage: string;
  lastLoginAt: Date | null;
  lastLoginIp: string | null;
  lastLoginIpInfo: SessionIpInfo | null;
  lastLoginUserAgent: string | null;
  lastLoginProvider: string | null;
  lastLoginSource: UserSourceType;
  authProviders: string[];
  createdAt: Date;
  updatedAt: Date;
  subscriptionPlan: string;
  subscriptionStatus: string;
  subscriptionCycle: string | null;
  subscriptionCurrentPeriodEnd: Date | null;
  subscriptionUpdatedAt: Date | null;
  socialLinks: Array<{ platform: string; url: string }>;
  bio: string | null;
  sessions: Array<{
    id: string;
    createdAt: Date;
    updatedAt: Date;
    expiresAt: Date;
    ipAddress: string | null;
    ipInfo: SessionIpInfo | null;
    userAgent: string | null;
    source: UserSourceType;
  }>;
  accounts: Array<{
    id: string;
    providerId: string;
    accountId: string;
    createdAt: Date;
  }>;
  subscription: PanelUserSubscriptionOverview;
};

type PanelManagedUser = typeof user.$inferSelect;

export async function listUsersForFilterService(
  context: PanelContext,
  input: { search?: string; limit: number }
): Promise<UserFilterItem[]> {
  const { search, limit } = input;
  const { db } = context;
  const conditions: SQL[] = [
    eq(user.role, "USER"),
    ...buildUserListConditions({ search }),
  ];
  const whereClause = combineFilters(conditions);

  return db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
    })
    .from(user)
    .where(whereClause)
    .orderBy(desc(user.updatedAt))
    .limit(limit);
}

export async function listUsersService(
  context: PanelContext,
  input: {
    page: number;
    limit: number;
    search?: string;
    role?: string;
    status?: "normal" | "ban";
    dateFrom?: Date;
    dateTo?: Date;
    sortOrder: "asc" | "desc";
  }
): Promise<PanelUserListResult> {
  const { page, limit, search, role, status, dateFrom, dateTo, sortOrder } =
    input;
  const { db } = context;
  const offset = getPaginationOffset({ page, pageSize: limit });

  const conditions = buildUserListConditions({
    search,
    role,
    status,
    dateFrom,
    dateTo,
  });
  const whereClause = combineFilters(conditions);

  const totalResult = await db
    .select({ count: count() })
    .from(user)
    .where(whereClause);
  const total = getCountFromResult(totalResult);

  // Fetch just the latest session per user; avoid loading their entire session history.
  const users = await db.query.user.findMany({
    columns: {
      id: true,
      name: true,
      email: true,
      primaryLanguage: true,
      role: true,
      image: true,
      banned: true,
      banReason: true,
      createdAt: true,
      lastLoginAt: true,
      lastLoginIp: true,
      lastLoginIpInfo: true,
      lastLoginUserAgent: true,
      lastLoginProvider: true,
      subscriptionProvider: true,
      subscriptionPlan: true,
      subscriptionStatus: true,
      subscriptionCycle: true,
      subscriptionCurrentPeriodEnd: true,
      subscriptionUpdatedAt: true,
    },
    with: {
      sessions: {
        where: (s) => isNull(s.impersonatedBy),
        columns: {
          ipAddress: true,
          ipInfo: true,
          userAgent: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: (s, { desc }) => [desc(s.updatedAt), desc(s.createdAt)],
        limit: 1,
      },
      accounts: {
        columns: { providerId: true },
        orderBy: (a, { desc }) => [desc(a.updatedAt), desc(a.createdAt)],
      },
    },
    where: whereClause,
    orderBy: [getSortOrder(user.createdAt, sortOrder), desc(user.id)],
    limit,
    offset,
  });

  const userIds = users.map((row) => row.id);
  const userBillingRows = userIds.length
    ? await db
        .select({
          userId: billingSubscriptions.userId,
          provider: billingSubscriptions.provider,
          plan: billingSubscriptions.plan,
          status: billingSubscriptions.status,
          cycle: billingSubscriptions.cycle,
          currentPeriodEnd: billingSubscriptions.currentPeriodEnd,
          updatedAt: billingSubscriptions.updatedAt,
        })
        .from(billingSubscriptions)
        .where(inArray(billingSubscriptions.userId, userIds))
        .orderBy(desc(billingSubscriptions.updatedAt))
    : [];

  const billingRowsByUser = new Map<
    string,
    Array<(typeof userBillingRows)[number]>
  >();
  for (const billingRow of userBillingRows) {
    const existing = billingRowsByUser.get(billingRow.userId) ?? [];
    existing.push(billingRow);
    billingRowsByUser.set(billingRow.userId, existing);
  }

  const now = new Date();
  const items = users.map((row) => {
    const latestSession = row.sessions[0];
    const snapshot = resolveMergedLoginSnapshot({
      persistedLoginAt: row.lastLoginAt,
      persistedIp: row.lastLoginIp,
      persistedIpInfo: row.lastLoginIpInfo,
      persistedUserAgent: row.lastLoginUserAgent,
      persistedProvider: row.lastLoginProvider,
      sessionTimestamp: latestSession?.updatedAt ?? latestSession?.createdAt,
      sessionIp: latestSession?.ipAddress,
      sessionIpInfo: latestSession?.ipInfo,
      sessionUserAgent: latestSession?.userAgent,
      accountProviders: row.accounts.map((acc) => acc.providerId),
    });

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      primaryLanguage: row.primaryLanguage?.trim() || DEFAULT_PRIMARY_LANGUAGE,
      role: row.role ?? UserRole.USER,
      image: row.image,
      banned: row.banned,
      banReason: row.banReason,
      createdAt: row.createdAt,
      lastSignedIn: snapshot.lastSignedIn,
      lastLoginIp: snapshot.lastLoginIp,
      lastLoginCountryCode: snapshot.lastLoginCountryCode,
      lastLoginCity: snapshot.lastLoginCity,
      lastLoginSource: snapshot.lastLoginSource,
      lastLoginProvider: snapshot.lastLoginProvider,
      authProviders: snapshot.authProviders,
      subscription: resolveUserSubscriptionOverview({
        userRow: row,
        billingRows: billingRowsByUser.get(row.id) ?? [],
        now,
      }),
    };
  });
  return buildPaginationResult(items, total, { page, pageSize: limit });
}

export async function getUserByIdService(
  context: PanelContext,
  input: { id: string }
): Promise<PanelUserDetail> {
  const { db } = context;
  const userData = await db.query.user.findFirst({
    where: eq(user.id, input.id),
    with: {
      sessions: {
        where: (s) => isNull(s.impersonatedBy),
        orderBy: (sessionTable, { desc }) => [
          desc(sessionTable.updatedAt),
          desc(sessionTable.createdAt),
        ],
        limit: 20,
        columns: {
          id: true,
          createdAt: true,
          updatedAt: true,
          expiresAt: true,
          ipAddress: true,
          ipInfo: true,
          userAgent: true,
        },
      },
      accounts: {
        orderBy: (accountTable, { desc }) => [
          desc(accountTable.updatedAt),
          desc(accountTable.createdAt),
        ],
        columns: {
          id: true,
          providerId: true,
          accountId: true,
          createdAt: true,
        },
      },
    },
  });

  if (!userData) {
    throw new ORPCError("NOT_FOUND", { message: "User not found" });
  }

  const parsedSessions = userData.sessions.map((sessionItem) => ({
    ...sessionItem,
    ipAddress: sessionItem.ipAddress?.trim() || null,
    ipInfo: parseSessionIpInfo(sessionItem.ipInfo),
    source: getUserSourceFromUserAgent(sessionItem.userAgent),
  }));

  const latestSession = parsedSessions[0];
  const snapshot = resolveMergedLoginSnapshot({
    persistedLoginAt: userData.lastLoginAt,
    persistedIp: userData.lastLoginIp,
    persistedIpInfo: userData.lastLoginIpInfo,
    persistedUserAgent: userData.lastLoginUserAgent,
    persistedProvider: userData.lastLoginProvider,
    sessionTimestamp: latestSession?.updatedAt ?? latestSession?.createdAt,
    sessionIp: latestSession?.ipAddress,
    sessionIpInfo: latestSession?.ipInfo,
    sessionUserAgent: latestSession?.userAgent,
    accountProviders: userData.accounts.map((acc) => acc.providerId),
  });

  const userBillingRows = await db
    .select({
      provider: billingSubscriptions.provider,
      plan: billingSubscriptions.plan,
      status: billingSubscriptions.status,
      cycle: billingSubscriptions.cycle,
      currentPeriodEnd: billingSubscriptions.currentPeriodEnd,
      updatedAt: billingSubscriptions.updatedAt,
    })
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, input.id))
    .orderBy(desc(billingSubscriptions.updatedAt));

  const subscriptionOverview = resolveUserSubscriptionOverview({
    userRow: userData,
    billingRows: userBillingRows,
  });

  return {
    ...userData,
    primaryLanguage:
      userData.primaryLanguage?.trim() || DEFAULT_PRIMARY_LANGUAGE,
    lastLoginAt: snapshot.lastSignedIn,
    lastLoginIp: snapshot.lastLoginIp,
    lastLoginIpInfo: snapshot.lastLoginIpInfo,
    lastLoginUserAgent: snapshot.lastLoginUserAgent,
    lastLoginProvider: snapshot.lastLoginProvider,
    lastLoginSource: snapshot.lastLoginSource,
    authProviders: snapshot.authProviders,
    sessions: parsedSessions,
    subscription: subscriptionOverview,
  };
}

export async function getUserStatsService(
  context: PanelContext,
  input: { id: string }
): Promise<{ totalPosts: number; publishedPosts: number }> {
  const { db } = context;
  const totalResult = await db
    .select({ count: count() })
    .from(posts)
    .where(and(eq(posts.createdById, input.id), isNull(posts.deletedAt)));

  const publishedResult = await db
    .select({ count: count() })
    .from(posts)
    .where(
      and(
        eq(posts.createdById, input.id),
        eq(posts.status, "published"),
        isNull(posts.deletedAt)
      )
    );

  return {
    totalPosts: getCountFromResult(totalResult),
    publishedPosts: getCountFromResult(publishedResult),
  };
}

type UserMutationContext = ProtectedAppContext & { clientIp?: string | null };

function logUserAction(
  context: UserMutationContext,
  action: "create" | "update" | "delete" | "batch_delete" | "ban" | "unban",
  targetId: string | null,
  summary: string,
  metadata: Record<string, unknown> = {}
) {
  return recordEventLog(context.db, {
    eventType: "ADMIN_ACTION",
    source: "panel",
    userId: context.session.user.id,
    ipAddress: context.clientIp,
    targetType: "user",
    targetId,
    summary,
    metadata: { action: `user.${action}`, ...metadata },
  });
}

export async function createUserService(
  context: UserMutationContext,
  input: {
    name: string;
    email: string;
    role: "ADMIN" | "USER";
    image?: string | null;
    password: string;
  }
): Promise<PanelManagedUser> {
  const { password, ...userData } = input;
  const { db } = context;

  const existing = await db.query.user.findFirst({
    where: eq(user.email, input.email),
  });
  if (existing) {
    throw new ORPCError("CONFLICT", { message: "Email already exists" });
  }

  const userId = generateId();
  const hashedPassword = await hashPassword(password);
  const [newUser] = await db
    .insert(user)
    .values({
      id: userId,
      ...userData,
      emailVerified: true,
    })
    .returning();
  if (!newUser) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Failed to create user",
    });
  }

  await db.insert(account).values({
    id: generateId(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: hashedPassword,
  });

  await logUserAction(context, "create", userId, `Created user ${userId}`, {
    role: newUser.role,
  });
  return newUser;
}

export async function updateUserService(
  context: UserMutationContext,
  input: {
    id: string;
    name?: string;
    email?: string;
    role?: "ADMIN" | "USER";
    image?: string | null;
    password?: string;
  }
): Promise<PanelManagedUser> {
  const { id, password, ...updateData } = input;
  const { db } = context;

  const existing = await db.query.user.findFirst({
    where: eq(user.id, id),
  });
  if (!existing) {
    throw new ORPCError("NOT_FOUND", { message: "User not found" });
  }

  if (updateData.email && updateData.email !== existing.email) {
    const emailExists = await db.query.user.findFirst({
      where: eq(user.email, updateData.email),
    });
    if (emailExists) {
      throw new ORPCError("CONFLICT", { message: "Email already exists" });
    }
  }

  const [updated] = await db
    .update(user)
    .set({
      ...updateData,
      updatedAt: new Date(),
    })
    .where(eq(user.id, id))
    .returning();
  if (!updated) {
    throw new ORPCError("NOT_FOUND", { message: "User not found" });
  }

  if (password) {
    const hashedPassword = await hashPassword(password);
    await db
      .update(account)
      .set({
        password: hashedPassword,
        updatedAt: new Date(),
      })
      .where(and(eq(account.userId, id), eq(account.providerId, "credential")));
  }

  // Only field names and role changes belong in the audit log, never credentials.
  const changedFields = (["name", "email", "role", "image"] as const).filter(
    (field) => existing[field] !== updated[field]
  );
  await logUserAction(context, "update", id, `Updated user ${id}`, {
    changedFields,
    previousRole: existing.role,
    role: updated.role,
    passwordUpdated: Boolean(password),
  });
  return updated;
}

export async function deleteUserService(
  context: UserMutationContext,
  input: { id: string }
): Promise<{ success: true }> {
  const { db } = context;
  const existing = await db.query.user.findFirst({
    where: eq(user.id, input.id),
  });
  if (!existing) {
    throw new ORPCError("NOT_FOUND", { message: "User not found" });
  }

  if (existing.role === UserRole.ADMIN) {
    throw new ORPCError("FORBIDDEN", {
      message: "Admin users cannot be deleted. Use ban instead.",
    });
  }

  await db.delete(postLikes).where(eq(postLikes.userId, input.id));
  await db
    .update(posts)
    .set({ deletedAt: new Date(), isPublic: false })
    .where(eq(posts.createdById, input.id));
  await db.delete(user).where(eq(user.id, input.id));
  await logUserAction(context, "delete", input.id, `Deleted user ${input.id}`);

  return { success: true };
}

export async function batchDeleteUsersService(
  context: UserMutationContext,
  input: { ids: string[] }
): Promise<{ success: true; deletedCount: number; skippedCount: number }> {
  const { db } = context;
  const usersToDelete = await db
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(inArray(user.id, input.ids));

  const nonAdminIds = usersToDelete
    .filter(
      (currentUser: { role: string | null }) =>
        currentUser.role !== UserRole.ADMIN
    )
    .map((currentUser: { id: string }) => currentUser.id);

  if (nonAdminIds.length === 0) {
    throw new ORPCError("FORBIDDEN", {
      message: "No users can be deleted. Admin users cannot be deleted.",
    });
  }

  await db.delete(postLikes).where(inArray(postLikes.userId, nonAdminIds));
  await db
    .update(posts)
    .set({ deletedAt: new Date(), isPublic: false })
    .where(inArray(posts.createdById, nonAdminIds));
  await db.delete(user).where(inArray(user.id, nonAdminIds));
  await logUserAction(
    context,
    "batch_delete",
    null,
    `Deleted ${nonAdminIds.length} users`,
    {
      deletedIds: nonAdminIds,
      skippedCount: input.ids.length - nonAdminIds.length,
    }
  );

  return {
    success: true,
    deletedCount: nonAdminIds.length,
    skippedCount: input.ids.length - nonAdminIds.length,
  };
}

export async function banUserService(
  context: UserMutationContext,
  input: { id: string; reason: string; expiresAt?: Date }
): Promise<PanelManagedUser> {
  const { db } = context;
  const [updated] = await db
    .update(user)
    .set({
      banned: true,
      banReason: input.reason,
      banExpires: input.expiresAt ?? null,
      updatedAt: new Date(),
    })
    .where(eq(user.id, input.id))
    .returning();
  if (!updated) {
    throw new ORPCError("NOT_FOUND", { message: "User not found" });
  }

  await db.delete(session).where(eq(session.userId, input.id));
  await logUserAction(context, "ban", input.id, `Banned user ${input.id}`, {
    reason: input.reason,
    expiresAt: input.expiresAt?.toISOString() ?? null,
  });
  return updated;
}

export async function unbanUserService(
  context: UserMutationContext,
  input: { id: string }
): Promise<PanelManagedUser> {
  const { db } = context;
  const [updated] = await db
    .update(user)
    .set({
      banned: false,
      banReason: null,
      banExpires: null,
      updatedAt: new Date(),
    })
    .where(eq(user.id, input.id))
    .returning();
  if (!updated) {
    throw new ORPCError("NOT_FOUND", { message: "User not found" });
  }

  await logUserAction(context, "unban", input.id, `Unbanned user ${input.id}`);
  return updated;
}
