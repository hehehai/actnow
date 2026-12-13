import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ClientOutputs } from "@/lib/orpc-types";
import { cn } from "@/lib/utils";

type DashboardStatsData = ClientOutputs["panel"]["stat"]["getDashboardStats"];

function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function TrendBadge({
  percent,
  label,
  invertColor = false,
}: {
  percent: number;
  label: string;
  invertColor?: boolean;
}) {
  const isUp = percent > 0;
  const isFlat = percent === 0;
  const isGood = invertColor ? percent <= 0 : percent >= 0;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-medium text-[11px] tabular-nums",
        isFlat
          ? "bg-muted text-muted-foreground"
          : isGood
            ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
            : "bg-rose-500/12 text-rose-700 dark:text-rose-400"
      )}
    >
      {isUp ? "+" : ""}
      {percent}% {label}
    </span>
  );
}

interface KpiCardProps {
  title: string;
  icon: string;
  value: string;
  secondaryValue?: string;
  trendPercent: number;
  trendLabel: string;
  invertTrendColor?: boolean;
  footnote: string;
  to?:
    | "/panel/users"
    | "/panel/posts"
    | "/panel/feedback"
    | "/panel/referrals"
    | "/panel/logs";
  alertHighlight?: boolean;
}

function KpiCard({
  title,
  icon,
  value,
  secondaryValue,
  trendPercent,
  trendLabel,
  invertTrendColor,
  footnote,
  to,
  alertHighlight,
}: KpiCardProps) {
  const inner = (
    <Card
      className={cn(
        "h-full transition-colors",
        to && "hover:border-brand-border",
        alertHighlight &&
          "border-rose-500/40 bg-rose-500/[0.03] dark:border-rose-500/35"
      )}
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between gap-2 font-medium text-muted-foreground text-xs">
          <span className="flex items-center gap-2">
            <span
              className={cn(
                icon,
                "size-4",
                alertHighlight
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-brand"
              )}
            />
            {title}
          </span>
          <TrendBadge
            invertColor={invertTrendColor}
            label={trendLabel}
            percent={trendPercent}
          />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5">
        <div className="flex items-baseline gap-2 font-semibold tabular-nums">
          <span
            className={cn(
              "text-2xl tracking-tight sm:text-3xl",
              alertHighlight && "text-rose-600 dark:text-rose-400"
            )}
          >
            {value}
          </span>
          {secondaryValue ? (
            <span className="font-medium text-muted-foreground text-xs">
              {secondaryValue}
            </span>
          ) : null}
        </div>
        <p className="text-muted-foreground text-xs leading-relaxed">
          {footnote}
        </p>
      </CardContent>
    </Card>
  );

  if (to) {
    return (
      <Link className="block rounded-xl" to={to}>
        {inner}
      </Link>
    );
  }
  return inner;
}

export function StatCards({ data }: { data: DashboardStatsData }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <KpiCard
        footnote={`${data.users.today} today · ${data.users.last7Days} in 7 days · ${data.users.currentMonth} this month`}
        icon="i-hugeicons-user-group"
        title="Users"
        to="/panel/users"
        trendLabel="sign-ups / 7d"
        trendPercent={data.users.changePercent}
        value={data.users.total.toLocaleString()}
      />
      <KpiCard
        footnote={`Pro ${data.subscribers.pro} · Pro+ ${data.subscribers.proPlus} · ${data.subscribers.last7Days} new in 7 days`}
        icon="i-hugeicons-crown"
        title="Active subscribers"
        to="/panel/users"
        trendLabel="new / 7d"
        trendPercent={data.subscribers.changePercent}
        value={data.subscribers.total.toLocaleString()}
      />
      <KpiCard
        footnote={`${data.posts.published} published · ${data.posts.draft} drafts · ${data.posts.currentMonth} new this month`}
        icon="i-hugeicons-task-daily-02"
        title="Posts"
        to="/panel/posts"
        trendLabel="vs last month"
        trendPercent={data.posts.changePercent}
        value={data.posts.total.toLocaleString()}
      />
      <KpiCard
        footnote={`${data.feedback.total} total · ${data.feedback.last7Days} received in 7 days`}
        icon="i-hugeicons-chat-feedback-01"
        title="Pending feedback"
        to="/panel/feedback"
        trendLabel="new / 7d"
        trendPercent={data.feedback.changePercent}
        value={data.feedback.pending.toLocaleString()}
      />
      <KpiCard
        footnote={`${data.referrals.activeLinks} active links · ${data.referrals.totalClicks} clicks · ${data.referrals.convertedUsers} conversions · ${formatUsd(data.referrals.commissionCents)} commission`}
        icon="i-hugeicons-share-08"
        title="Referrals"
        to="/panel/referrals"
        secondaryValue={`${formatUsd(data.referrals.totalRevenueCents)} revenue`}
        trendLabel="new / 7d"
        trendPercent={data.referrals.changePercent}
        value={data.referrals.totalAttributions.toLocaleString()}
      />
      <KpiCard
        alertHighlight={data.alerts.errors24h > 0}
        footnote={`${data.alerts.warnings24h} warnings · ${data.alerts.events24h} events in 24 hours`}
        icon="i-hugeicons-alert-02"
        title="Errors · 24h"
        to="/panel/logs"
        invertTrendColor
        trendLabel="vs prior 24h"
        trendPercent={data.alerts.changePercent}
        value={data.alerts.errors24h.toLocaleString()}
      />
    </div>
  );
}
