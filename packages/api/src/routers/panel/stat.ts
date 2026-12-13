import {
  type DashboardPeriod,
  dashboardPeriodSchema,
  getMonthRange,
  getEffectiveSubscriptionPlan,
  SubscriptionPlan,
  SubscriptionStatus,
} from "@actnow/common";
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  sql,
} from "@actnow/db";
import { user } from "@actnow/db/schema/auth";
import { billingSubscriptions } from "@actnow/db/schema/billing";
import { eventLogs } from "@actnow/db/schema/events";
import { feedbacks } from "@actnow/db/schema/feedback";
import { posts } from "@actnow/db/schema/posts";
import {
  referralAttributions,
  referralClicks,
  referralLinks,
} from "@actnow/db/schema/referrals";
import { adminProcedure } from "../../index";
import { calculateChangePercent, getCountFromResult } from "../../lib/utils";

const PERIOD_DAYS: Record<DashboardPeriod, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

const DAY = 86_400_000;
function rangeStart(period: DashboardPeriod) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return new Date(today.getTime() - (PERIOD_DAYS[period] - 1) * DAY);
}

export const statRouter = {
  getDashboardStats: adminProcedure.handler(async ({ context }) => {
    const { db } = context;
    const now = new Date();
    const today = new Date(now).setUTCHours(0, 0, 0, 0);
    const last24h = now.getTime() - DAY;
    const prev24h = last24h - DAY;
    const last7d = now.getTime() - 7 * DAY;
    const prev7d = last7d - 7 * DAY;
    const thisMonth = getMonthRange(0).start.getTime();
    const lastMonth = getMonthRange(1).start.getTime();
    const entitled = [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING];

    // Group comparisons by table so the dashboard only needs one query per aggregate.
    const [
      [users],
      billing,
      legacy,
      [newSubs],
      [content],
      [feedback],
      activeLinks,
      totalClicks,
      [referrals],
      [alerts],
    ] = await Promise.all([
      db
        .select({
          total: count(),
          today: sql<number>`count(*) filter (where ${user.createdAt} >= ${today})`,
          last7Days: sql<number>`count(*) filter (where ${user.createdAt} >= ${last7d})`,
          prev7Days: sql<number>`count(*) filter (where ${user.createdAt} >= ${prev7d} and ${user.createdAt} < ${last7d})`,
          currentMonth: sql<number>`count(*) filter (where ${user.createdAt} >= ${thisMonth})`,
          previousMonth: sql<number>`count(*) filter (where ${user.createdAt} >= ${lastMonth} and ${user.createdAt} < ${thisMonth})`,
        })
        .from(user),
      db
        .select({
          userId: billingSubscriptions.userId,
          provider: billingSubscriptions.provider,
          plan: billingSubscriptions.plan,
          status: billingSubscriptions.status,
          currentPeriodEnd: billingSubscriptions.currentPeriodEnd,
        })
        .from(billingSubscriptions)
        .where(inArray(billingSubscriptions.status, entitled)),
      db
        .select({
          userId: user.id,
          provider: user.subscriptionProvider,
          plan: user.subscriptionPlan,
          status: user.subscriptionStatus,
          currentPeriodEnd: user.subscriptionCurrentPeriodEnd,
        })
        .from(user)
        .leftJoin(
          billingSubscriptions,
          eq(user.id, billingSubscriptions.userId)
        )
        .where(
          and(
            inArray(user.subscriptionStatus, entitled),
            isNull(billingSubscriptions.id)
          )
        ),
      db
        .select({
          last7Days: sql<number>`count(*) filter (where ${billingSubscriptions.createdAt} >= ${last7d})`,
          prev7Days: sql<number>`count(*) filter (where ${billingSubscriptions.createdAt} < ${last7d})`,
        })
        .from(billingSubscriptions)
        .where(
          and(
            gte(billingSubscriptions.createdAt, new Date(prev7d)),
            inArray(billingSubscriptions.plan, [
              SubscriptionPlan.PRO,
              SubscriptionPlan.PRO_PLUS,
            ])
          )
        ),
      db
        .select({
          total: count(),
          published: sql<number>`count(*) filter (where ${posts.status} = 'published')`,
          draft: sql<number>`count(*) filter (where ${posts.status} = 'draft')`,
          currentMonth: sql<number>`count(*) filter (where ${posts.createdAt} >= ${thisMonth})`,
          previousMonth: sql<number>`count(*) filter (where ${posts.createdAt} >= ${lastMonth} and ${posts.createdAt} < ${thisMonth})`,
        })
        .from(posts)
        .where(isNull(posts.deletedAt)),
      db
        .select({
          total: count(),
          pending: sql<number>`count(*) filter (where ${feedbacks.status} = 'PENDING')`,
          last7Days: sql<number>`count(*) filter (where ${feedbacks.createdAt} >= ${last7d})`,
          prev7Days: sql<number>`count(*) filter (where ${feedbacks.createdAt} >= ${prev7d} and ${feedbacks.createdAt} < ${last7d})`,
        })
        .from(feedbacks)
        .where(isNull(feedbacks.deletedAt)),
      db
        .select({ count: count() })
        .from(referralLinks)
        .where(eq(referralLinks.status, "active"))
        .then(getCountFromResult),
      db
        .select({ count: count() })
        .from(referralClicks)
        .then(getCountFromResult),
      db
        .select({
          totalAttributions: count(),
          convertedUsers: count(referralAttributions.convertedAt),
          totalRevenueCents: sql<number>`coalesce(sum(${referralAttributions.totalRevenueCents}), 0)`,
          commissionCents: sql<number>`coalesce(sum(${referralAttributions.commissionCents}), 0)`,
          last7Days: sql<number>`count(*) filter (where ${referralAttributions.attributedAt} >= ${last7d})`,
          prev7Days: sql<number>`count(*) filter (where ${referralAttributions.attributedAt} >= ${prev7d} and ${referralAttributions.attributedAt} < ${last7d})`,
        })
        .from(referralAttributions),
      db
        .select({
          events24h: sql<number>`count(*) filter (where ${eventLogs.createdAt} >= ${last24h})`,
          errors24h: sql<number>`count(*) filter (where ${eventLogs.createdAt} >= ${last24h} and ${eventLogs.severity} = 'error')`,
          warnings24h: sql<number>`count(*) filter (where ${eventLogs.createdAt} >= ${last24h} and ${eventLogs.severity} = 'warning')`,
          errorsPrev24h: sql<number>`count(*) filter (where ${eventLogs.createdAt} < ${last24h} and ${eventLogs.severity} = 'error')`,
        })
        .from(eventLogs)
        .where(gte(eventLogs.createdAt, new Date(prev24h))),
    ]);
    if (!users || !newSubs || !content || !feedback || !referrals || !alerts) {
      throw new Error("Missing dashboard aggregates");
    }

    // Match the billing snapshot: take each user's highest entitled plan and ignore expired grants.
    const active = new Map<string, string>();
    for (const row of [...billing, ...legacy]) {
      const plan = getEffectiveSubscriptionPlan({ ...row, now });
      if (
        plan !== SubscriptionPlan.FREE &&
        active.get(row.userId) !== SubscriptionPlan.PRO_PLUS
      ) {
        active.set(row.userId, plan);
      }
    }
    const pro = Array.from(active.values()).filter(
      (plan) => plan === SubscriptionPlan.PRO
    ).length;
    return {
      users: {
        ...users,
        changePercent: calculateChangePercent(users.last7Days, users.prev7Days),
      },
      subscribers: {
        ...newSubs,
        total: active.size,
        pro,
        proPlus: active.size - pro,
        changePercent: calculateChangePercent(
          newSubs.last7Days,
          newSubs.prev7Days
        ),
      },
      posts: {
        ...content,
        changePercent: calculateChangePercent(
          content.currentMonth,
          content.previousMonth
        ),
      },
      feedback: {
        ...feedback,
        changePercent: calculateChangePercent(
          feedback.last7Days,
          feedback.prev7Days
        ),
      },
      referrals: {
        ...referrals,
        activeLinks,
        totalClicks,
        changePercent: calculateChangePercent(
          referrals.last7Days,
          referrals.prev7Days
        ),
      },
      alerts: {
        ...alerts,
        changePercent: calculateChangePercent(
          alerts.errors24h,
          alerts.errorsPrev24h
        ),
      },
    };
  }),

  getDashboardTrends: adminProcedure
    .input(dashboardPeriodSchema)
    .handler(async ({ context, input }) => {
      const { db } = context;
      const start = rangeStart(input.period);
      const userDay = sql<string>`date(${user.createdAt} / 1000, 'unixepoch')`;
      const subDay = sql<string>`date(${billingSubscriptions.createdAt} / 1000, 'unixepoch')`;
      const [usersBeforeRange, userRows, subRows] = await Promise.all([
        db
          .select({ count: count() })
          .from(user)
          .where(lt(user.createdAt, start))
          .then(getCountFromResult),
        db
          .select({ date: userDay, count: count() })
          .from(user)
          .where(gte(user.createdAt, start))
          .groupBy(userDay),
        db
          .select({
            date: subDay,
            pro: sql<number>`count(*) filter (where ${billingSubscriptions.plan} = ${SubscriptionPlan.PRO})`,
            proPlus: sql<number>`count(*) filter (where ${billingSubscriptions.plan} = ${SubscriptionPlan.PRO_PLUS})`,
          })
          .from(billingSubscriptions)
          .where(gte(billingSubscriptions.createdAt, start))
          .groupBy(subDay),
      ]);
      const userCountsByDate = new Map(
        userRows.map((row) => [row.date, row.count])
      );
      const subByDate = new Map(subRows.map((row) => [row.date, row]));
      const buckets = Array.from(
        { length: PERIOD_DAYS[input.period] },
        (_, i) => {
          const date = new Date(start.getTime() + i * DAY);
          return {
            date: date.toISOString().slice(0, 10),
            label: `${date.getUTCMonth() + 1}/${date.getUTCDate()}`,
          };
        }
      );
      let runningUsers = usersBeforeRange;
      const userGrowthItems = buckets.map((bucket) => {
        const newUsers = userCountsByDate.get(bucket.date) ?? 0;
        runningUsers += newUsers;
        return {
          date: bucket.date,
          label: bucket.label,
          newUsers,
          cumulativeUsers: runningUsers,
        };
      });

      const subscriptionItems = buckets.map((bucket) => {
        const entry = subByDate.get(bucket.date) ?? { pro: 0, proPlus: 0 };
        return {
          date: bucket.date,
          label: bucket.label,
          pro: entry.pro,
          proPlus: entry.proPlus,
          total: entry.pro + entry.proPlus,
        };
      });

      return {
        period: input.period,
        userGrowth: {
          totalNew: runningUsers - usersBeforeRange,
          currentTotal: runningUsers,
          items: userGrowthItems,
        },
        subscriptionGrowth: {
          totalNew: subscriptionItems.reduce(
            (sum, item) => sum + item.total,
            0
          ),
          items: subscriptionItems,
        },
      };
    }),

  getDashboardDistributions: adminProcedure
    .input(dashboardPeriodSchema)
    .handler(async ({ context, input }) => {
      const { db } = context;
      const start = rangeStart(input.period);
      const [languages, recentActivities] = await Promise.all([
        db
          .select({ language: user.primaryLanguage, users: count() })
          .from(user)
          .where(gte(user.createdAt, start))
          .groupBy(user.primaryLanguage)
          .orderBy(desc(count())),
        db
          .select({
            id: eventLogs.id,
            eventType: eventLogs.eventType,
            source: eventLogs.source,
            severity: eventLogs.severity,
            summary: eventLogs.summary,
            userName: user.name,
            createdAt: eventLogs.createdAt,
          })
          .from(eventLogs)
          .leftJoin(user, eq(eventLogs.userId, user.id))
          .where(gte(eventLogs.createdAt, start))
          .orderBy(desc(eventLogs.createdAt), desc(eventLogs.id))
          .limit(10),
      ]);
      return { period: input.period, languages, recentActivities };
    }),

  getUserGrowthChart: adminProcedure.handler(async ({ context }) => {
    const { db } = context;
    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ] as const;
    const lastThreeMonths: Array<{ month: string; count: number }> = [];

    for (let i = 2; i >= 0; i--) {
      const range = getMonthRange(i);
      const monthCount = getCountFromResult(
        await db
          .select({ count: count() })
          .from(user)
          .where(
            and(
              gte(user.createdAt, range.start),
              lt(user.createdAt, new Date(range.end.getTime() + 1))
            )
          )
      );
      lastThreeMonths.push({
        month: monthNames[new Date(range.start).getMonth()] ?? "",
        count: monthCount,
      });
    }

    return lastThreeMonths;
  }),
};
