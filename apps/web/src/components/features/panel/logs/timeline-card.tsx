import type { PanelLogSeverity } from "@actnow/common";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type TimelineSeverityFilter = PanelLogSeverity | "ALL";

export interface EventLogTimelineData {
  rangeStart: Date | string;
  rangeEnd: Date | string;
  bucketMs: number;
  items: Array<{
    bucket: number;
    start: Date | string;
    end: Date | string;
    info: number;
    warning: number;
    error: number;
  }>;
  totals: {
    info: number;
    warning: number;
    error: number;
  };
  total: number;
}

const STATUS_ITEMS: Array<{
  key: PanelLogSeverity;
  label: string;
  color: string;
  textClass: string;
}> = [
  {
    key: "info",
    label: "Info",
    color: "var(--chart-3)",
    textClass: "text-blue-600 dark:text-blue-400",
  },
  {
    key: "warning",
    label: "Warning",
    color: "var(--chart-1)",
    textClass: "text-amber-600 dark:text-amber-400",
  },
  {
    key: "error",
    label: "Error",
    color: "#ef4444",
    textClass: "text-rose-600 dark:text-rose-400",
  },
];

const chartConfig = Object.fromEntries(
  STATUS_ITEMS.map((item) => [
    item.key,
    { label: item.label, color: item.color },
  ])
) satisfies ChartConfig;

function formatTick(value: Date | string, bucketMs: number) {
  const date = new Date(value);
  if (bucketMs >= 24 * 60 * 60 * 1000) {
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatRange(start: Date | string, end: Date | string) {
  const startDate = new Date(start);
  const endDate = new Date(end);
  const fmt = new Intl.DateTimeFormat("en-US", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${fmt.format(startDate)} – ${fmt.format(endDate)}`;
}

export function EventLogTimelineCard({
  data,
  isLoading,
  selectedSeverity,
  onSeverityChange,
  onRangeSelect,
}: {
  data?: EventLogTimelineData;
  isLoading?: boolean;
  selectedSeverity: TimelineSeverityFilter;
  onSeverityChange: (severity: TimelineSeverityFilter) => void;
  onRangeSelect: (start: Date, end: Date, severity?: PanelLogSeverity) => void;
}) {
  const totals = data?.totals ?? { info: 0, warning: 0, error: 0 };
  const total = data?.total ?? 0;

  const items = useMemo(
    () =>
      data?.items.map((item) => ({
        ...item,
        start: new Date(item.start),
        end: new Date(item.end),
      })) ?? [],
    [data?.items]
  );

  const handleBarClick = (severity: PanelLogSeverity, index: number) => {
    const item = items[index];
    if (!item || item.end <= item.start) return;
    onRangeSelect(item.start, item.end, severity);
  };

  return (
    <Card className="gap-0 py-0 shadow-sm">
      <CardHeader className="gap-3 border-b px-4 py-3 sm:flex sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand/60" />
              <span className="relative inline-flex size-2.5 rounded-full bg-brand" />
            </span>
            <CardTitle className="text-base">Event timeline</CardTitle>
          </div>
          <p className="text-muted-foreground text-xs">
            {data
              ? formatRange(data.rangeStart, data.rangeEnd)
              : "Loading timeline…"}{" "}
            · Select a bar to filter by time and severity.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="font-semibold text-xl tabular-nums tracking-tight">
            {total.toLocaleString("en-US")}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_ITEMS.map((item) => (
              <button
                aria-label={`Filter by ${item.label}`}
                aria-pressed={selectedSeverity === item.key}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 transition-colors hover:bg-muted/60",
                  selectedSeverity === item.key &&
                    "border-foreground/30 bg-muted"
                )}
                disabled={isLoading}
                key={item.key}
                onClick={() =>
                  onSeverityChange(
                    selectedSeverity === item.key ? "ALL" : item.key
                  )
                }
                type="button"
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className={cn("font-medium text-xs", item.textClass)}>
                  {item.label}
                </span>
                <span className="font-semibold text-xs tabular-nums">
                  {totals[item.key].toLocaleString("en-US")}
                </span>
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="px-4 py-3">
        {isLoading ? (
          <Skeleton className="h-40 w-full rounded-lg" />
        ) : (
          <ChartContainer
            className="aspect-auto h-40 w-full"
            config={chartConfig}
          >
            <BarChart
              accessibilityLayer
              data={items}
              margin={{ bottom: 0, left: 0, right: 8, top: 8 }}
            >
              <CartesianGrid
                stroke="var(--border)"
                strokeDasharray="2 4"
                vertical={false}
              />
              <XAxis
                axisLine={false}
                dataKey="start"
                interval="preserveStartEnd"
                minTickGap={32}
                tickFormatter={(value) =>
                  formatTick(value, data?.bucketMs ?? 3600_000)
                }
                tickLine={false}
                tickMargin={8}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                width={36}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(_, payload) => {
                      const item = payload[0]?.payload as
                        | (typeof items)[number]
                        | undefined;
                      return item ? formatRange(item.start, item.end) : "";
                    }}
                  />
                }
                cursor={{ fill: "var(--muted)", opacity: 0.45 }}
              />
              {STATUS_ITEMS.map((item, index) => (
                <Bar
                  className="cursor-pointer"
                  dataKey={item.key}
                  fill={`var(--color-${item.key})`}
                  key={item.key}
                  onClick={(_, barIndex) => handleBarClick(item.key, barIndex)}
                  radius={index === STATUS_ITEMS.length - 1 ? [4, 4, 0, 0] : 0}
                  stackId="events"
                />
              ))}
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}
