import { getPrimaryLanguageLabel } from "@actnow/common/user-locale";
import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/formatters";
import type { ClientOutputs } from "@/lib/orpc-types";
import { EVENT_TYPE_LABELS, SEVERITY_LABELS } from "../logs/constants";
import { DASHBOARD_PERIOD_LABEL_MAP } from "./dashboard-chart-header";

type DashboardDistributions =
  ClientOutputs["panel"]["stat"]["getDashboardDistributions"];
export function DistributionsBoard({ data }: { data: DashboardDistributions }) {
  const total = data.languages.reduce((sum, row) => sum + row.users, 0);
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>
            New users by language · {DASHBOARD_PERIOD_LABEL_MAP[data.period]}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {data.languages.map((row) => (
            <div className="space-y-1.5" key={row.language}>
              <div className="flex justify-between">
                <span>{getPrimaryLanguageLabel(row.language)}</span>
                <span>{row.users.toLocaleString()}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-brand"
                  style={{ width: `${(row.users / total) * 100}%` }}
                />
              </div>
            </div>
          ))}
          {!total && (
            <p className="text-muted-foreground">
              No new users in this period.
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex items-center justify-between gap-2">
          <CardTitle>Recent activity</CardTitle>
          <Link className="text-sm underline" to="/panel/logs">
            All events
          </Link>
        </CardHeader>
        <CardContent className="divide-y text-sm">
          {data.recentActivities.map((event) => (
            <div className="flex items-center gap-3 py-2" key={event.id}>
              <Badge
                variant={
                  event.severity === "error"
                    ? "destructive"
                    : event.severity === "warning"
                      ? "secondary"
                      : "outline"
                }
              >
                {SEVERITY_LABELS[event.severity]}
              </Badge>
              <div className="min-w-0 flex-1">
                <div className="truncate">
                  {EVENT_TYPE_LABELS[event.eventType] ?? event.eventType}{" "}
                  {event.userName && `· ${event.userName}`}
                </div>
                <div className="truncate text-muted-foreground text-xs">
                  {event.summary || event.source}
                </div>
              </div>
              <span className="text-muted-foreground text-xs">
                {formatDateTime(event.createdAt)}
              </span>
            </div>
          ))}
          {!data.recentActivities.length && (
            <p className="text-muted-foreground">No events in this period.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
