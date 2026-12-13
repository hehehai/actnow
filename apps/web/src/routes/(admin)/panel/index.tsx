import type { DashboardPeriod } from "@actnow/common";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  DASHBOARD_PERIOD_LABEL_MAP,
  DASHBOARD_PERIOD_OPTIONS,
} from "@/components/features/panel/dashboard/dashboard-chart-header";
import { DistributionsBoard } from "@/components/features/panel/dashboard/distributions-board";
import { StatCards } from "@/components/features/panel/dashboard/stat-cards";
import { SubscriptionGrowthChart } from "@/components/features/panel/dashboard/subscription-growth-chart";
import { UserGrowthChart } from "@/components/features/panel/dashboard/user-growth-chart";
import { NavMainHeader } from "@/components/features/panel/layout/nav-main-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { orpc } from "@/lib/orpc";
import { createPageMeta } from "@/lib/seo";

const dashboardMeta = createPageMeta({
  title: "Overview",
  description: "Actnow studio overview.",
  url: "/panel",
  noIndex: true,
});

export const Route = createFileRoute("/(admin)/panel/")({
  component: RouteComponent,
  head: () => ({
    meta: dashboardMeta.meta,
    links: dashboardMeta.links,
  }),
});

function StatCardsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <Card key={i}>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-4 w-48" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ChartCardSkeleton() {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-3.5 w-52" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-16" />
          <Skeleton className="h-8 w-28" />
        </div>
      </CardHeader>
      <CardContent>
        <Skeleton className="h-72 w-full rounded-lg" />
      </CardContent>
    </Card>
  );
}

function RouteComponent() {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState<DashboardPeriod>("30d");
  const [isRefreshing, setIsRefreshing] = useState(false);

  const statsQuery = useQuery(orpc.panel.stat.getDashboardStats.queryOptions());
  const trendsQuery = useQuery(
    orpc.panel.stat.getDashboardTrends.queryOptions({
      input: { period },
    })
  );
  const distributionsQuery = useQuery(
    orpc.panel.stat.getDashboardDistributions.queryOptions({
      input: { period },
    })
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await queryClient.invalidateQueries({
        queryKey: orpc.panel.stat.key(),
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div className="w-full">
      <NavMainHeader
        left={
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-semibold text-lg tracking-tight">Overview</h1>
            {statsQuery.data ? (
              <div className="hidden items-center gap-1.5 sm:flex">
                <Badge variant="outline">
                  {statsQuery.data.posts.published} published posts
                </Badge>
                {statsQuery.data.feedback.pending > 0 ? (
                  <Link
                    search={{
                      search: "",
                      status: "PENDING",
                      sortBy: "createdAt",
                      sortOrder: "desc",
                      page: 1,
                    }}
                    to="/panel/feedback"
                  >
                    <Badge variant="secondary">
                      Pending feedback: {statsQuery.data.feedback.pending}
                    </Badge>
                  </Link>
                ) : null}
              </div>
            ) : null}
          </div>
        }
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              items={DASHBOARD_PERIOD_OPTIONS}
              onValueChange={(value) => {
                if (value) setPeriod(value as DashboardPeriod);
              }}
              value={period}
            >
              <SelectTrigger
                aria-label="Chart period"
                className="w-28"
                size="sm"
              >
                <SelectValue>{DASHBOARD_PERIOD_LABEL_MAP[period]}</SelectValue>
              </SelectTrigger>
              <SelectContent align="end" alignItemWithTrigger={false}>
                {DASHBOARD_PERIOD_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={isRefreshing}
              onClick={handleRefresh}
              size="sm"
              variant="outline"
            >
              <span
                className={`i-hugeicons-refresh size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </Button>
            <Button
              render={<Link to="/panel/tools" />}
              size="sm"
              variant="outline"
            >
              <span className="i-hugeicons-tools size-3.5" />
              Tools
            </Button>
          </div>
        }
      />

      <div className="space-y-6 p-6">
        {/* 6 Core KPI Cards */}
        {statsQuery.isError ? (
          <p role="alert">Could not load the overview. Refresh to retry.</p>
        ) : !statsQuery.data ? (
          <StatCardsSkeleton />
        ) : (
          <StatCards data={statsQuery.data} />
        )}

        {/* Row 1 Charts: User Growth & Subscription Growth */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {trendsQuery.isError ? (
            <p role="alert">Could not load charts. Refresh to retry.</p>
          ) : !trendsQuery.data ? (
            <>
              <ChartCardSkeleton />
              <ChartCardSkeleton />
            </>
          ) : (
            <>
              <UserGrowthChart
                data={trendsQuery.data.userGrowth}
                onPeriodChange={setPeriod}
                period={period}
              />
              <SubscriptionGrowthChart
                data={trendsQuery.data.subscriptionGrowth}
                onPeriodChange={setPeriod}
                period={period}
              />
            </>
          )}
        </div>

        {distributionsQuery.isError ? (
          <p role="alert">Could not load activity. Refresh to retry.</p>
        ) : !distributionsQuery.data ? (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <ChartCardSkeleton />
            <ChartCardSkeleton />
          </div>
        ) : (
          <DistributionsBoard data={distributionsQuery.data} />
        )}
      </div>
    </div>
  );
}
