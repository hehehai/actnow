import type { DashboardPeriod } from "@actnow/common";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from "recharts";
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

export interface UserGrowthTrendData {
  totalNew: number;
  currentTotal: number;
  items: Array<{
    date: string;
    label: string;
    newUsers: number;
    cumulativeUsers: number;
  }>;
}

const chartConfig = {
  newUsers: {
    label: "New users",
    color: "var(--chart-1)",
  },
  cumulativeUsers: {
    label: "Total users",
    color: "var(--chart-3)",
  },
} satisfies ChartConfig;

export function UserGrowthChart({
  data,
  period,
  onPeriodChange,
}: {
  data: UserGrowthTrendData;
  period: DashboardPeriod;
  onPeriodChange: (period: DashboardPeriod) => void;
}) {
  return (
    <Card>
      <DashboardChartHeader
        description="Daily sign-ups and total users (UTC)"
        icon="i-hugeicons-user-group"
        onPeriodChange={onPeriodChange}
        period={period}
        title="User growth"
        totalLabel={`new · total ${data.currentTotal.toLocaleString("en-US")}`}
        totalValue={data.totalNew}
      />
      <CardContent>
        <ChartContainer
          className="aspect-auto h-64 w-full"
          config={chartConfig}
        >
          <ComposedChart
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
              yAxisId="left"
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              orientation="right"
              tickLine={false}
              width={44}
              yAxisId="right"
            />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar
              dataKey="newUsers"
              fill="var(--color-newUsers)"
              radius={[4, 4, 0, 0]}
              yAxisId="left"
            />
            <Line
              dataKey="cumulativeUsers"
              dot={false}
              stroke="var(--color-cumulativeUsers)"
              strokeWidth={2}
              type="monotone"
              yAxisId="right"
            />
          </ComposedChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
