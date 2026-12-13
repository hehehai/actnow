import type { DashboardPeriod } from "@actnow/common";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { DashboardChartHeader } from "@/components/features/panel/dashboard/dashboard-chart-header";
import { Card, CardContent } from "@/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

export interface SubscriptionGrowthTrendData {
  totalNew: number;
  items: Array<{
    date: string;
    label: string;
    pro: number;
    proPlus: number;
    total: number;
  }>;
}

const chartConfig = {
  pro: {
    label: "Actnow Pro",
    color: "var(--chart-2)",
  },
  proPlus: {
    label: "Actnow Pro+",
    color: "var(--chart-5)",
  },
} satisfies ChartConfig;

export function SubscriptionGrowthChart({
  data,
  period,
  onPeriodChange,
}: {
  data: SubscriptionGrowthTrendData;
  period: DashboardPeriod;
  onPeriodChange: (period: DashboardPeriod) => void;
}) {
  return (
    <Card>
      <DashboardChartHeader
        description="New billing subscriptions by plan (UTC)"
        icon="i-hugeicons-crown"
        onPeriodChange={onPeriodChange}
        period={period}
        title="Subscription growth"
        totalLabel="new subscriptions"
        totalValue={data.totalNew}
      />
      <CardContent>
        <ChartContainer
          className="aspect-auto h-64 w-full"
          config={chartConfig}
        >
          <BarChart
            accessibilityLayer
            data={data.items}
            margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis
              axisLine={false}
              dataKey="label"
              minTickGap={24}
              tickLine={false}
              tickMargin={10}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar
              dataKey="pro"
              fill="var(--color-pro)"
              radius={[0, 0, 0, 0]}
              stackId="subs"
            />
            <Bar
              dataKey="proPlus"
              fill="var(--color-proPlus)"
              radius={[4, 4, 0, 0]}
              stackId="subs"
            />
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
