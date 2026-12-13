import { getSnapshotFromBillingSubscriptions } from "@actnow/auth/subscription-snapshot";
import {
  getEffectiveSubscriptionPlan,
  isManualSubscriptionExpired,
  isSubscriptionEntitled,
  type ManualSubscriptionDuration,
  type ManualSubscriptionPlan,
  type ManualSubscriptionUpdate,
  normalizeSubscriptionCycle,
  normalizeSubscriptionPlan,
  normalizeSubscriptionStatus,
  SubscriptionCycle,
  SubscriptionPlan,
  SubscriptionProvider,
  SubscriptionStatus,
} from "@actnow/common";
import { desc, eq, recordEventLog } from "@actnow/db";
import { user } from "@actnow/db/schema/auth";
import { billingSubscriptions } from "@actnow/db/schema/billing";
import { ORPCError } from "@orpc/server";
import type { ApiDb, ProtectedAppContext } from "../../lib/context-types";

export const MANUAL_SUBSCRIPTION_DURATION_DAYS: Record<
  ManualSubscriptionDuration,
  number | null
> = {
  "7d": 7,
  "14d": 14,
  "30d": 30,
  "90d": 90,
  "1y": 365,
  lifetime: null,
};

export const MANUAL_SUBSCRIPTION_DURATION_LABELS: Record<
  ManualSubscriptionDuration,
  string
> = {
  "7d": "7 days",
  "14d": "14 days",
  "30d": "30 days",
  "90d": "90 days",
  "1y": "1 year",
  lifetime: "Lifetime",
};

export function getManualSubscriptionExternalId(userId: string): string {
  return `manual_${userId}`;
}

export function addManualSubscriptionDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function toDateOrNull(value?: Date | string | null): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export interface ManualGrantExistingRecord {
  plan?: string | null;
  status?: string | null;
  cycle?: string | null;
  currentPeriodEnd?: Date | string | null;
}

export function computeManualGrantPeriod(input: {
  plan: ManualSubscriptionPlan;
  duration: ManualSubscriptionDuration;
  existing?: ManualGrantExistingRecord | null;
  now?: Date;
}): {
  cycle: "manual" | "lifetime";
  periodEnd: Date | null;
} {
  const now = input.now ?? new Date();
  const days = MANUAL_SUBSCRIPTION_DURATION_DAYS[input.duration];

  if (days === null) {
    return {
      cycle: SubscriptionCycle.LIFETIME,
      periodEnd: null,
    };
  }

  const existingEnd = toDateOrNull(input.existing?.currentPeriodEnd);
  const canExtend =
    input.existing?.status === SubscriptionStatus.ACTIVE &&
    normalizeSubscriptionPlan(input.existing?.plan) === input.plan &&
    existingEnd !== null &&
    existingEnd.getTime() > now.getTime();

  const baseDate = canExtend && existingEnd ? existingEnd : now;

  return {
    cycle: SubscriptionCycle.MANUAL,
    periodEnd: addManualSubscriptionDays(baseDate, days),
  };
}

export interface BillingSubscriptionRecordLike {
  provider: string;
  plan: string;
  status: string;
  cycle: string | null;
  currentPeriodEnd: Date | null;
  updatedAt?: Date | null;
}

export interface PanelUserSubscriptionOverview {
  plan: string;
  status: string;
  cycle: string | null;
  provider: string | null;
  periodEnd: Date | null;
  updatedAt: Date | null;
  manual: {
    plan: string;
    status: string;
    cycle: string | null;
    periodEnd: Date | null;
    updatedAt: Date | null;
    isActive: boolean;
  };
  natural: {
    provider: string | null;
    plan: string;
    status: string;
    cycle: string | null;
    periodEnd: Date | null;
  };
}

export function resolveUserSubscriptionOverview(input: {
  userRow: {
    subscriptionProvider?: string | null;
    subscriptionPlan: string;
    subscriptionStatus: string;
    subscriptionCycle: string | null;
    subscriptionCurrentPeriodEnd: Date | null;
    subscriptionUpdatedAt?: Date | null;
  };
  billingRows: BillingSubscriptionRecordLike[];
  now?: Date;
}): PanelUserSubscriptionOverview {
  const now = input.now ?? new Date();
  const manualRow = input.billingRows.find(
    (row) => row.provider.toLowerCase() === SubscriptionProvider.MANUAL
  );
  const naturalRows = input.billingRows.filter(
    (row) => row.provider.toLowerCase() !== SubscriptionProvider.MANUAL
  );

  // Manual subscription summary
  let manualPlan: string = SubscriptionPlan.FREE;
  let manualStatus: string = SubscriptionStatus.FREE;
  let manualCycle: string | null = null;
  let manualPeriodEnd: Date | null = null;
  let manualUpdatedAt: Date | null = null;
  let manualIsActive = false;

  if (manualRow) {
    const expired = isManualSubscriptionExpired({
      provider: manualRow.provider,
      currentPeriodEnd: manualRow.currentPeriodEnd,
      now,
    });
    const entitled = isSubscriptionEntitled(manualRow.status) && !expired;
    manualIsActive = entitled;
    manualPlan = entitled
      ? normalizeSubscriptionPlan(manualRow.plan)
      : SubscriptionPlan.FREE;
    manualStatus = expired
      ? "EXPIRED"
      : normalizeSubscriptionStatus(manualRow.status);
    manualCycle = entitled ? normalizeSubscriptionCycle(manualRow.cycle) : null;
    manualPeriodEnd = manualRow.currentPeriodEnd;
    manualUpdatedAt = manualRow.updatedAt ?? null;
  } else if (
    input.userRow.subscriptionProvider?.toLowerCase() ===
    SubscriptionProvider.MANUAL
  ) {
    const expired = isManualSubscriptionExpired({
      provider: input.userRow.subscriptionProvider,
      currentPeriodEnd: input.userRow.subscriptionCurrentPeriodEnd,
      now,
    });
    const entitled =
      isSubscriptionEntitled(input.userRow.subscriptionStatus) && !expired;
    manualIsActive = entitled;
    manualPlan = entitled
      ? normalizeSubscriptionPlan(input.userRow.subscriptionPlan)
      : SubscriptionPlan.FREE;
    manualStatus = expired
      ? "EXPIRED"
      : normalizeSubscriptionStatus(input.userRow.subscriptionStatus);
    manualCycle = entitled
      ? normalizeSubscriptionCycle(input.userRow.subscriptionCycle)
      : null;
    manualPeriodEnd = input.userRow.subscriptionCurrentPeriodEnd;
    manualUpdatedAt = input.userRow.subscriptionUpdatedAt ?? null;
  }

  // Natural subscription summary (Stripe / Apple / Google)
  const naturalSnapshot = getSnapshotFromBillingSubscriptions(naturalRows, now);

  // Effective access summary
  let effectivePlan: string;
  let effectiveStatus: string;
  let effectiveCycle: string | null;
  let effectiveProvider: string | null;
  let effectivePeriodEnd: Date | null;

  if (input.billingRows.length > 0) {
    const effectiveSnapshot = getSnapshotFromBillingSubscriptions(
      input.billingRows,
      now
    );
    effectivePlan = effectiveSnapshot.plan;
    effectiveStatus = effectiveSnapshot.status;
    effectiveCycle = effectiveSnapshot.cycle;
    effectiveProvider = effectiveSnapshot.provider ?? null;
    effectivePeriodEnd = effectiveSnapshot.currentPeriodEnd;
  } else {
    effectivePlan = getEffectiveSubscriptionPlan({
      plan: input.userRow.subscriptionPlan,
      status: input.userRow.subscriptionStatus,
      provider: input.userRow.subscriptionProvider,
      currentPeriodEnd: input.userRow.subscriptionCurrentPeriodEnd,
      now,
    });
    const expired = isManualSubscriptionExpired({
      provider: input.userRow.subscriptionProvider,
      currentPeriodEnd: input.userRow.subscriptionCurrentPeriodEnd,
      now,
    });
    effectiveStatus = expired
      ? SubscriptionStatus.FREE
      : normalizeSubscriptionStatus(input.userRow.subscriptionStatus);
    effectiveCycle =
      effectivePlan === SubscriptionPlan.FREE
        ? null
        : normalizeSubscriptionCycle(input.userRow.subscriptionCycle);
    effectiveProvider =
      effectivePlan === SubscriptionPlan.FREE
        ? null
        : (input.userRow.subscriptionProvider ?? null);
    effectivePeriodEnd =
      effectivePlan === SubscriptionPlan.FREE
        ? null
        : input.userRow.subscriptionCurrentPeriodEnd;
  }

  return {
    plan: effectivePlan,
    status: effectiveStatus,
    cycle: effectiveCycle,
    provider: effectiveProvider,
    periodEnd: effectivePeriodEnd,
    updatedAt: input.userRow.subscriptionUpdatedAt ?? manualUpdatedAt ?? null,
    manual: {
      plan: manualPlan,
      status: manualStatus,
      cycle: manualCycle,
      periodEnd: manualPeriodEnd,
      updatedAt: manualUpdatedAt,
      isActive: manualIsActive,
    },
    natural: {
      provider: naturalSnapshot.provider ?? null,
      plan: naturalSnapshot.plan,
      status: naturalSnapshot.status,
      cycle: naturalSnapshot.cycle,
      periodEnd: naturalSnapshot.currentPeriodEnd,
    },
  };
}

export async function setManualSubscription(input: {
  db: ApiDb;
  userId: string;
  actorId: string;
  ipAddress?: string | null;
  action: ManualSubscriptionUpdate["action"];
  plan?: ManualSubscriptionPlan;
  duration?: ManualSubscriptionDuration;
  reason: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const [targetUser] = await input.db
    .select({
      id: user.id,
      email: user.email,
      subscriptionProvider: user.subscriptionProvider,
      subscriptionPlan: user.subscriptionPlan,
      subscriptionStatus: user.subscriptionStatus,
      subscriptionCycle: user.subscriptionCycle,
      subscriptionCurrentPeriodEnd: user.subscriptionCurrentPeriodEnd,
      subscriptionUpdatedAt: user.subscriptionUpdatedAt,
    })
    .from(user)
    .where(eq(user.id, input.userId))
    .limit(1);

  if (!targetUser) {
    throw new ORPCError("NOT_FOUND", { message: "User not found" });
  }

  const externalId = getManualSubscriptionExternalId(input.userId);
  const existingRows = await input.db
    .select({
      id: billingSubscriptions.id,
      provider: billingSubscriptions.provider,
      externalSubscriptionId: billingSubscriptions.externalSubscriptionId,
      plan: billingSubscriptions.plan,
      status: billingSubscriptions.status,
      cycle: billingSubscriptions.cycle,
      currentPeriodEnd: billingSubscriptions.currentPeriodEnd,
      updatedAt: billingSubscriptions.updatedAt,
    })
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, input.userId))
    .orderBy(desc(billingSubscriptions.updatedAt));

  const existingManual = existingRows.find(
    (row) =>
      row.externalSubscriptionId === externalId ||
      row.provider.toLowerCase() === SubscriptionProvider.MANUAL
  );

  let nextManualPlan: string = SubscriptionPlan.FREE;
  let nextManualStatus: string = SubscriptionStatus.FREE;
  let nextManualCycle: string | null = null;
  let nextManualPeriodEnd: Date | null = null;

  if (input.action === "GRANT") {
    const grantPlan: ManualSubscriptionPlan =
      input.plan ?? SubscriptionPlan.PRO;
    const grantDuration: ManualSubscriptionDuration = input.duration ?? "30d";
    const computed = computeManualGrantPeriod({
      plan: grantPlan,
      duration: grantDuration,
      existing: existingManual,
      now,
    });
    nextManualPlan = grantPlan;
    nextManualStatus = SubscriptionStatus.ACTIVE;
    nextManualCycle = computed.cycle;
    nextManualPeriodEnd = computed.periodEnd;

    await input.db
      .insert(billingSubscriptions)
      .values({
        id: existingManual?.id ?? crypto.randomUUID(),
        userId: input.userId,
        provider: SubscriptionProvider.MANUAL,
        externalCustomerId: null,
        externalSubscriptionId: externalId,
        plan: nextManualPlan,
        cycle: nextManualCycle,
        status: nextManualStatus,
        currentPeriodEnd: nextManualPeriodEnd,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: billingSubscriptions.externalSubscriptionId,
        set: {
          plan: nextManualPlan,
          cycle: nextManualCycle,
          status: nextManualStatus,
          currentPeriodEnd: nextManualPeriodEnd,
          updatedAt: now,
        },
      });
  } else if (existingManual) {
    await input.db
      .update(billingSubscriptions)
      .set({
        plan: SubscriptionPlan.FREE,
        cycle: null,
        status: SubscriptionStatus.FREE,
        currentPeriodEnd: null,
        updatedAt: now,
      })
      .where(eq(billingSubscriptions.id, existingManual.id));
  }

  const allSubs = await input.db
    .select({
      provider: billingSubscriptions.provider,
      plan: billingSubscriptions.plan,
      status: billingSubscriptions.status,
      cycle: billingSubscriptions.cycle,
      currentPeriodEnd: billingSubscriptions.currentPeriodEnd,
      updatedAt: billingSubscriptions.updatedAt,
    })
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.userId, input.userId))
    .orderBy(desc(billingSubscriptions.updatedAt));

  const snapshot = getSnapshotFromBillingSubscriptions(allSubs, now);

  await input.db
    .update(user)
    .set({
      subscriptionProvider: snapshot.provider ?? null,
      subscriptionPlan: snapshot.plan,
      subscriptionStatus: snapshot.status,
      subscriptionCycle: snapshot.cycle,
      subscriptionCurrentPeriodEnd: snapshot.currentPeriodEnd,
      subscriptionUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(user.id, input.userId));

  const planDisplay =
    nextManualPlan === SubscriptionPlan.PRO_PLUS ? "Pro+" : "Pro";
  const durationLabel = input.duration
    ? MANUAL_SUBSCRIPTION_DURATION_LABELS[input.duration]
    : "";
  const summary =
    input.action === "GRANT"
      ? `Granted ${planDisplay} (${durationLabel}): ${input.reason}`
      : `Revoked manual subscription: ${input.reason}`;

  const auditLogId = await recordEventLog(input.db, {
    eventType: "ADMIN_ACTION",
    source: "panel",
    severity: "info",
    summary,
    ipAddress: input.ipAddress ?? null,
    userId: input.actorId,
    targetId: input.userId,
    targetType: "user",
    metadata: {
      action:
        input.action === "GRANT"
          ? "subscription.manual_grant"
          : "subscription.manual_revoke",
      actorId: input.actorId,
      targetUserId: input.userId,
      targetUserEmail: targetUser.email,
      grantedPlan: input.action === "GRANT" ? nextManualPlan : null,
      duration: input.action === "GRANT" ? (input.duration ?? "30d") : null,
      cycle: nextManualCycle,
      periodEnd: nextManualPeriodEnd?.toISOString() ?? null,
      reason: input.reason,
      previousPlan: targetUser.subscriptionPlan,
      previousProvider: targetUser.subscriptionProvider,
      effectivePlan: snapshot.plan,
      effectiveStatus: snapshot.status,
      effectiveProvider: snapshot.provider ?? null,
    },
  });

  const overview = resolveUserSubscriptionOverview({
    userRow: {
      subscriptionProvider: snapshot.provider ?? null,
      subscriptionPlan: snapshot.plan,
      subscriptionStatus: snapshot.status,
      subscriptionCycle: snapshot.cycle,
      subscriptionCurrentPeriodEnd: snapshot.currentPeriodEnd,
      subscriptionUpdatedAt: now,
    },
    billingRows: allSubs,
    now,
  });

  return {
    ...overview,
    auditLogId,
  };
}

export async function setManualSubscriptionService(
  context: ProtectedAppContext & { clientIp?: string | null },
  input: ManualSubscriptionUpdate
) {
  const actorId = context.session?.user.id;
  if (!actorId) {
    throw new ORPCError("UNAUTHORIZED");
  }
  return setManualSubscription({
    db: context.db,
    userId: input.userId,
    actorId,
    ipAddress: context.clientIp ?? null,
    action: input.action,
    plan: input.plan,
    duration: input.duration,
    reason: input.reason,
  });
}
