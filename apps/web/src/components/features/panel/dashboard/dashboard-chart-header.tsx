import type { DashboardPeriod } from "@actnow/common";
import type * as React from "react";
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const DASHBOARD_PERIOD_OPTIONS: Array<{
  value: DashboardPeriod;
  label: string;
}> = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
];

export const DASHBOARD_PERIOD_LABEL_MAP: Record<DashboardPeriod, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
};

interface DashboardChartHeaderProps {
  title: string;
  description?: string;
  icon: string;
  totalLabel?: string;
  totalValue: string | number;
  period?: DashboardPeriod;
  onPeriodChange?: (period: DashboardPeriod) => void;
  extra?: React.ReactNode;
}

export function DashboardChartHeader({
  title,
  description,
  icon,
  totalLabel,
  totalValue,
  period,
  onPeriodChange,
  extra,
}: DashboardChartHeaderProps) {
  return (
    <CardHeader className="flex flex-col items-stretch gap-3">
      <div className="flex w-full flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <span className={`${icon} size-5 shrink-0 text-brand`} />
            <span className="truncate">{title}</span>
          </CardTitle>
          {description ? (
            <CardDescription className="text-xs">{description}</CardDescription>
          ) : null}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <div className="text-right">
            <div className="font-semibold text-2xl tabular-nums leading-none">
              {typeof totalValue === "number"
                ? totalValue.toLocaleString("en-US")
                : totalValue}
            </div>
            {totalLabel ? (
              <div className="mt-1 text-muted-foreground text-xs">
                {totalLabel}
              </div>
            ) : null}
          </div>
          {period && onPeriodChange ? (
            <Select
              items={DASHBOARD_PERIOD_OPTIONS}
              onValueChange={(value) => {
                if (value) onPeriodChange(value as DashboardPeriod);
              }}
              value={period}
            >
              <SelectTrigger
                aria-label={`${title} period`}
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
          ) : null}
        </div>
      </div>
      {extra ? (
        <div className="flex w-full flex-wrap items-center gap-1.5">
          {extra}
        </div>
      ) : null}
    </CardHeader>
  );
}
