import {
  PANEL_LOG_SEVERITIES,
  PANEL_LOG_SOURCES,
  type PanelLogSeverity,
  type PanelLogSource,
} from "@actnow/common";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { toast } from "sonner";
import { z } from "zod";
import { NavMainHeader } from "@/components/features/panel/layout/nav-main-header";
import { CleanupLogsDialog } from "@/components/features/panel/logs/cleanup-logs-dialog";
import {
  downloadTextFile,
  EVENT_TYPE_LABELS,
  EVENT_TYPE_OPTIONS,
  SEVERITY_LABELS,
  SEVERITY_OPTIONS,
  SOURCE_LABELS,
  SOURCE_OPTIONS,
} from "@/components/features/panel/logs/constants";
import {
  type EventLogRecord,
  LogDetailSheet,
} from "@/components/features/panel/logs/log-detail-sheet";
import {
  EventLogTimelineCard,
  type TimelineSeverityFilter,
} from "@/components/features/panel/logs/timeline-card";
import { DateRangeFilter } from "@/components/shared/data-table/date-range-filter";
import { EmptyPlaceholder } from "@/components/shared/empty-placeholder";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib/formatters";
import { client, orpc } from "@/lib/orpc";
import { createPageMeta } from "@/lib/seo";

const SOURCE_VALUES = ["ALL", ...PANEL_LOG_SOURCES] as const;
const SEVERITY_VALUES = ["ALL", ...PANEL_LOG_SEVERITIES] as const;

const searchSchema = z.object({
  search: z.string().optional().default("").catch(""),
  eventType: z
    .enum(EVENT_TYPE_OPTIONS.map((opt) => opt.value))
    .optional()
    .default("ALL")
    .catch("ALL"),
  source: z.enum(SOURCE_VALUES).optional().default("ALL").catch("ALL"),
  severity: z.enum(SEVERITY_VALUES).optional().default("ALL").catch("ALL"),
  dateFrom: z.coerce.date().optional().catch(undefined),
  dateTo: z.coerce.date().optional().catch(undefined),
  rangeFrom: z.coerce.date().optional().catch(undefined),
  rangeTo: z.coerce.date().optional().catch(undefined),
  page: z.number().int().positive().optional().default(1).catch(1),
});

type SearchParams = z.infer<typeof searchSchema>;

const logsMeta = createPageMeta({
  title: "Event logs",
  description: "Search, inspect, export and clean up Actnow event logs.",
  url: "/panel/logs",
  noIndex: true,
});

export const Route = createFileRoute("/(admin)/panel/logs")({
  component: PanelLogsPage,
  validateSearch: searchSchema,
  head: () => ({
    meta: logsMeta.meta,
    links: logsMeta.links,
  }),
});

function severityBadgeVariant(
  severity: string
): "destructive" | "secondary" | "outline" {
  if (severity === "error") return "destructive";
  if (severity === "warning") return "secondary";
  return "outline";
}

function PanelLogsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();

  const [checkedIds, setSelectedIds] = useState<string[]>([]);
  const [inspectLog, setInspectLog] = useState<EventLogRecord | null>(null);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [batchDeleteConfirmOpen, setBatchDeleteConfirmOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const updateSearch = (updates: Partial<SearchParams>) => {
    setSelectedIds([]);
    void navigate({
      search: (prev: SearchParams) => ({ ...prev, ...updates }),
      replace: updates.search !== undefined,
    });
  };

  const sharedFilters = {
    search: search.search || undefined,
    eventType: search.eventType === "ALL" ? undefined : search.eventType,
    source:
      search.source === "ALL" ? undefined : (search.source as PanelLogSource),
    severity:
      search.severity === "ALL"
        ? undefined
        : (search.severity as PanelLogSeverity),
    dateFrom: search.dateFrom,
    dateTo: search.dateTo
      ? new Date(new Date(search.dateTo).setHours(23, 59, 59, 999))
      : undefined,
  };

  const timelineQuery = useQuery(
    orpc.panel.logs.timeline.queryOptions({
      input: sharedFilters,
    })
  );

  const listQuery = useQuery(
    orpc.panel.logs.listEvents.queryOptions({
      input: {
        ...sharedFilters,
        rangeFrom: search.rangeFrom,
        rangeTo: search.rangeTo,
        page: search.page,
        limit: 25,
      },
    })
  );

  const batchDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => client.panel.logs.deleteEvents({ ids }),
    onSuccess: (res) => {
      toast.success(`Deleted ${res.deletedCount} events`);
      setSelectedIds([]);
      setBatchDeleteConfirmOpen(false);
      void queryClient.invalidateQueries({ queryKey: orpc.panel.logs.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.panel.stat.key() });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not delete events"
      );
    },
  });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey: orpc.panel.logs.key() });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const res = await client.panel.logs.exportEventsCsv({
        ...sharedFilters,
        rangeFrom: search.rangeFrom,
        rangeTo: search.rangeTo,
      });
      downloadTextFile(res.filename, res.csv);
      toast.success(`Exported ${res.count.toLocaleString()} events to CSV`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not export CSV");
    } finally {
      setIsExporting(false);
    }
  };

  const handleTimelineSeverityChange = (severity: TimelineSeverityFilter) => {
    updateSearch({
      severity,
      page: 1,
    });
  };

  const handleTimelineRangeSelect = (
    start: Date,
    end: Date,
    severity?: PanelLogSeverity
  ) => {
    updateSearch({
      rangeFrom: start,
      rangeTo: end,
      ...(severity ? { severity } : {}),
      page: 1,
    });
  };

  const handleDateRangeChange = (range: DateRange | undefined) => {
    updateSearch({
      dateFrom: range?.from,
      dateTo: range?.to,
      rangeFrom: undefined,
      rangeTo: undefined,
      page: 1,
    });
  };

  const hasAnyFilter = Boolean(
    search.search ||
    search.eventType !== "ALL" ||
    search.source !== "ALL" ||
    search.severity !== "ALL" ||
    search.dateFrom ||
    search.dateTo ||
    search.rangeFrom ||
    search.rangeTo
  );

  const resetAllFilters = () => {
    updateSearch({
      search: "",
      eventType: "ALL",
      source: "ALL",
      severity: "ALL",
      dateFrom: undefined,
      dateTo: undefined,
      rangeFrom: undefined,
      rangeTo: undefined,
      page: 1,
    });
  };

  const items = listQuery.data?.items ?? [];
  // Refreshes and browser navigation can change which rows are visible.
  const selectedIds = items
    .filter((row) => checkedIds.includes(row.id))
    .map((row) => row.id);
  const allVisibleSelected =
    items.length > 0 && items.every((row) => selectedIds.includes(row.id));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(items.map((row) => row.id));
    } else {
      setSelectedIds([]);
    }
  };

  const toggleSelectOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) =>
      checked
        ? prev.includes(id)
          ? prev
          : [...prev, id]
        : prev.filter((x) => x !== id)
    );
  };

  const dateRange: DateRange | undefined =
    search.dateFrom || search.dateTo
      ? { from: search.dateFrom, to: search.dateTo }
      : undefined;

  return (
    <div className="w-full">
      <NavMainHeader
        left={
          <div className="flex items-center gap-2.5">
            <h1 className="font-semibold text-lg tracking-tight">Event logs</h1>
            {listQuery.data ? (
              <Badge variant="outline">
                {listQuery.data.total.toLocaleString()}
              </Badge>
            ) : null}
          </div>
        }
        right={
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 ? (
              <Button
                onClick={() => setBatchDeleteConfirmOpen(true)}
                size="sm"
                variant="destructive"
              >
                <span className="i-hugeicons-delete-02 size-3.5" />
                Delete ({selectedIds.length})
              </Button>
            ) : null}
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
              disabled={isExporting}
              title="Export the first 5,000 matching events"
              onClick={handleExportCsv}
              size="sm"
              variant="outline"
            >
              <span className="i-hugeicons-download-01 size-3.5" />
              {isExporting ? "Exporting…" : "Export CSV"}
            </Button>
            <Button
              onClick={() => setCleanupOpen(true)}
              size="sm"
              variant="outline"
            >
              <span className="i-hugeicons-clean size-3.5" />
              Clean up
            </Button>
          </div>
        }
      />

      <div className="space-y-5 p-6">
        {/* Interactive Stacked Timeline */}
        {timelineQuery.isError ? (
          <p role="alert">Unable to load the timeline.</p>
        ) : (
          <EventLogTimelineCard
            data={timelineQuery.data}
            isLoading={timelineQuery.isLoading}
            onRangeSelect={handleTimelineRangeSelect}
            onSeverityChange={handleTimelineSeverityChange}
            selectedSeverity={search.severity}
          />
        )}

        {/* Active Timeline Window Drill-down Indicator */}
        {search.rangeFrom && search.rangeTo ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-muted/50 px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="i-hugeicons-clock-01 size-4 text-brand" />
              <span>
                Time filter:
                <strong className="ml-1 font-mono">
                  {formatDateTime(search.rangeFrom)} –{" "}
                  {formatDateTime(search.rangeTo)}
                </strong>
              </span>
            </div>
            <Button
              onClick={() =>
                updateSearch({
                  rangeFrom: undefined,
                  rangeTo: undefined,
                  page: 1,
                })
              }
              size="xs"
              variant="ghost"
            >
              <span className="i-hugeicons-cancel-01 size-3.5" />
              Clear time filter
            </Button>
          </div>
        ) : null}

        {/* Multi-dimensional Filters */}
        <Card className="py-3">
          <CardContent className="flex flex-wrap items-center gap-2.5 px-4">
            <Input
              className="w-full sm:w-64"
              maxLength={256}
              onChange={(e) =>
                updateSearch({ search: e.target.value, page: 1 })
              }
              placeholder="Summary, email, IP, target ID…"
              value={search.search}
            />

            <Select
              items={SOURCE_OPTIONS}
              onValueChange={(value) =>
                updateSearch({
                  source: (value ?? "ALL") as SearchParams["source"],
                  page: 1,
                })
              }
              value={search.source}
            >
              <SelectTrigger aria-label="Filter by source" className="w-40">
                <SelectValue>{SOURCE_LABELS[search.source]}</SelectValue>
              </SelectTrigger>
              <SelectContent align="start" alignItemWithTrigger={false}>
                {SOURCE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              items={[...EVENT_TYPE_OPTIONS]}
              onValueChange={(value) =>
                updateSearch({ eventType: value ?? "ALL", page: 1 })
              }
              value={search.eventType}
            >
              <SelectTrigger aria-label="Filter by event type" className="w-40">
                <SelectValue>
                  {EVENT_TYPE_LABELS[search.eventType] ?? search.eventType}
                </SelectValue>
              </SelectTrigger>
              <SelectContent align="start" alignItemWithTrigger={false}>
                {EVENT_TYPE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              items={SEVERITY_OPTIONS}
              onValueChange={(value) =>
                updateSearch({
                  severity: (value ?? "ALL") as SearchParams["severity"],
                  page: 1,
                })
              }
              value={search.severity}
            >
              <SelectTrigger aria-label="Filter by severity" className="w-32">
                <SelectValue>{SEVERITY_LABELS[search.severity]}</SelectValue>
              </SelectTrigger>
              <SelectContent align="start" alignItemWithTrigger={false}>
                {SEVERITY_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <DateRangeFilter
              onChange={handleDateRangeChange}
              value={dateRange}
            />

            {hasAnyFilter ? (
              <Button onClick={resetAllFilters} size="sm" variant="ghost">
                <span className="i-hugeicons-cancel-01 size-3.5" />
                Reset filters
              </Button>
            ) : null}
          </CardContent>
        </Card>

        {/* Logs Data Table */}
        <Card className="overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="w-10 pl-4">
                  <Checkbox
                    aria-label="Select all events on this page"
                    checked={allVisibleSelected}
                    onCheckedChange={(checked) =>
                      toggleSelectAll(checked === true)
                    }
                  />
                </TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Event type</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Summary</TableHead>
                <TableHead>User / IP</TableHead>
                <TableHead className="pr-4 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {listQuery.isError ? (
                <TableRow>
                  <TableCell colSpan={8} role="alert">
                    Unable to load events. Refresh to retry.
                  </TableCell>
                </TableRow>
              ) : listQuery.isLoading ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="pl-4" colSpan={8}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : items.length > 0 ? (
                items.map((row) => (
                  <TableRow
                    className="cursor-pointer"
                    key={row.id}
                    onClick={() => setInspectLog(row)}
                  >
                    <TableCell
                      className="pl-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        aria-label={`Select event ${row.id}`}
                        checked={selectedIds.includes(row.id)}
                        onCheckedChange={(checked) =>
                          toggleSelectOne(row.id, checked === true)
                        }
                      />
                    </TableCell>
                    <TableCell className="font-mono text-muted-foreground text-xs tabular-nums">
                      {formatDateTime(row.createdAt)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={severityBadgeVariant(row.severity)}>
                        {SEVERITY_LABELS[row.severity] ?? row.severity}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium text-xs">
                      {EVENT_TYPE_LABELS[row.eventType] ?? row.eventType}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {SOURCE_LABELS[row.source] ?? row.source}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-sm whitespace-normal text-xs">
                      <span className="line-clamp-2">{row.summary || "—"}</span>
                    </TableCell>
                    <TableCell className="max-w-48 truncate text-muted-foreground text-xs">
                      <div>
                        {row.userEmail ||
                          row.userName ||
                          row.userId ||
                          "System / anonymous"}
                      </div>
                      {row.ipAddress ? (
                        <div className="font-mono text-[11px] opacity-80">
                          {row.ipAddress}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell
                      className="pr-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        onClick={() => setInspectLog(row)}
                        size="xs"
                        variant="outline"
                      >
                        Details
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell className="py-12" colSpan={8}>
                    <EmptyPlaceholder
                      description="Try adjusting your filters or expanding the date range."
                      icon="i-hugeicons-notebook-01"
                      title="No matching events"
                    />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>

        {/* Pagination */}
        {listQuery.data &&
        (listQuery.data.totalPages > 1 || search.page > 1) ? (
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>
              {listQuery.data.total.toLocaleString()} events · Page{" "}
              {listQuery.data.page} / {listQuery.data.totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                disabled={listQuery.data.page <= 1}
                onClick={() => updateSearch({ page: listQuery.data!.page - 1 })}
                size="xs"
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={listQuery.data.page >= listQuery.data.totalPages}
                onClick={() => updateSearch({ page: listQuery.data!.page + 1 })}
                size="xs"
                variant="outline"
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Log Detail Drawer */}
      <LogDetailSheet
        log={inspectLog}
        onOpenChange={(open) => {
          if (!open) setInspectLog(null);
        }}
      />

      {/* Cleanup Expired Logs Dialog + Secondary Confirmation */}
      <CleanupLogsDialog
        onCleaned={() => updateSearch({ page: 1 })}
        onOpenChange={setCleanupOpen}
        open={cleanupOpen}
      />

      {/* Batch Delete Confirmation */}
      <AlertDialog
        onOpenChange={setBatchDeleteConfirmOpen}
        open={batchDeleteConfirmOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete selected events?</AlertDialogTitle>
            <AlertDialogDescription>
              Permanently delete <strong>{selectedIds.length}</strong> selected
              events? This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={batchDeleteMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={batchDeleteMutation.isPending || !selectedIds.length}
              onClick={() => batchDeleteMutation.mutate(selectedIds)}
              variant="destructive"
            >
              {batchDeleteMutation.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
