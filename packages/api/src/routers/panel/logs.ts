import {
  panelEventLogCleanupSchema,
  panelEventLogDeleteSchema,
  panelEventLogFilterSchema,
  panelEventLogListSchema,
  panelEventLogTimelineSchema,
} from "@actnow/common";
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lt,
  lte,
  or,
  recordEventLog,
  type SQL,
  sql,
} from "@actnow/db";
import { user } from "@actnow/db/schema/auth";
import { EVENT_TYPES, eventLogs } from "@actnow/db/schema/events";
import { z } from "zod";
import { adminProcedure } from "../../index";
import {
  buildPaginationResult,
  combineFilters,
  getCountFromResult,
  getPaginationOffset,
} from "../../lib/utils";

function escapeCsvCell(value: unknown): string {
  const raw =
    value === null || value === undefined
      ? ""
      : typeof value === "string"
        ? value
        : JSON.stringify(value);
  // Neutralize formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

const eventType = z.enum(EVENT_TYPES).optional();
const filterSchema = panelEventLogFilterSchema.extend({ eventType });

function buildEventConditions(input: z.infer<typeof filterSchema>) {
  const from = input.rangeFrom ?? input.dateFrom;
  const to = input.rangeTo ?? input.dateTo;
  const conditions: Array<SQL | undefined> = [
    input.eventType ? eq(eventLogs.eventType, input.eventType) : undefined,
    input.source ? eq(eventLogs.source, input.source) : undefined,
    input.severity ? eq(eventLogs.severity, input.severity) : undefined,
    from ? gte(eventLogs.createdAt, from) : undefined,
    to ? lte(eventLogs.createdAt, to) : undefined,
  ];

  if (input.search) {
    const pattern = `%${input.search}%`;
    conditions.push(
      or(
        ilike(eventLogs.id, pattern),
        ilike(eventLogs.eventType, pattern),
        ilike(eventLogs.source, pattern),
        ilike(eventLogs.summary, pattern),
        ilike(eventLogs.targetType, pattern),
        ilike(eventLogs.targetId, pattern),
        ilike(eventLogs.ipAddress, pattern),
        ilike(eventLogs.userId, pattern),
        ilike(eventLogs.metadata, pattern),
        ilike(user.name, pattern),
        ilike(user.email, pattern)
      )
    );
  }

  return combineFilters(conditions);
}

function getTimelineRange(input: { dateFrom?: Date; dateTo?: Date }) {
  const rangeEnd = input.dateTo ?? new Date();
  const rangeStart = input.dateFrom
    ? new Date(input.dateFrom)
    : new Date(rangeEnd.getTime() - 24 * 60 * 60 * 1000);

  const durationMs = Math.max(
    rangeEnd.getTime() - rangeStart.getTime(),
    60 * 60 * 1000
  );
  const day = 86_400_000;
  const bucketMs =
    durationMs <= 2 * day
      ? day / 24
      : durationMs <= 14 * day
        ? day / 4
        : day * Math.ceil(durationMs / (120 * day));
  const bucketCount = Math.ceil(durationMs / bucketMs);
  return { rangeStart, rangeEnd, bucketMs, bucketCount };
}

function extractRequestMeta(metadata: Record<string, unknown> | null): {
  requestId: string | null;
  userAgent: string | null;
} {
  if (!metadata || typeof metadata !== "object") {
    return { requestId: null, userAgent: null };
  }
  const reqObj =
    metadata.request && typeof metadata.request === "object"
      ? (metadata.request as Record<string, unknown>)
      : null;

  const requestId =
    (typeof metadata.requestId === "string" ? metadata.requestId : null) ??
    (typeof reqObj?.requestId === "string" ? reqObj.requestId : null) ??
    (typeof metadata.cfRay === "string" ? metadata.cfRay : null);

  const userAgent =
    (typeof metadata.userAgent === "string" ? metadata.userAgent : null) ??
    (typeof reqObj?.userAgent === "string" ? reqObj.userAgent : null) ??
    (typeof metadata.ua === "string" ? metadata.ua : null);

  return { requestId, userAgent };
}

export const logsPanelRouter = {
  summary: adminProcedure.handler(async ({ context }) => {
    const now = Date.now();
    const last24h = now - 86_400_000;
    const last7d = now - 7 * 86_400_000;
    const [summary] = await context.db
      .select({
        totalEvents: count(),
        events24h: sql<number>`count(*) filter (where ${eventLogs.createdAt} >= ${last24h})`,
        events7d: sql<number>`count(*) filter (where ${eventLogs.createdAt} >= ${last7d})`,
        warnings24h: sql<number>`count(*) filter (where ${eventLogs.createdAt} >= ${last24h} and ${eventLogs.severity} = 'warning')`,
        errors24h: sql<number>`count(*) filter (where ${eventLogs.createdAt} >= ${last24h} and ${eventLogs.severity} = 'error')`,
        errors7d: sql<number>`count(*) filter (where ${eventLogs.createdAt} >= ${last7d} and ${eventLogs.severity} = 'error')`,
      })
      .from(eventLogs);
    if (!summary) throw new Error("Missing event summary");
    return summary;
  }),

  timeline: adminProcedure
    .input(panelEventLogTimelineSchema.extend({ eventType }))
    .handler(async ({ input, context }) => {
      const { db } = context;
      const range = getTimelineRange(input);
      const whereClause = buildEventConditions({
        ...input,
        rangeFrom: range.rangeStart,
        rangeTo: range.rangeEnd,
      });

      const bucketExpression = sql<number>`cast((${eventLogs.createdAt} - ${range.rangeStart.getTime()}) / ${range.bucketMs} as integer)`;

      const rows = await db
        .select({
          bucket: bucketExpression,
          severity: eventLogs.severity,
          count: count(),
        })
        .from(eventLogs)
        .leftJoin(user, eq(eventLogs.userId, user.id))
        .where(whereClause)
        .groupBy(bucketExpression, eventLogs.severity);

      const items = Array.from({ length: range.bucketCount }, (_, bucket) => {
        const start = new Date(
          range.rangeStart.getTime() + bucket * range.bucketMs
        );
        const end =
          bucket === range.bucketCount - 1
            ? range.rangeEnd
            : new Date(
                Math.min(
                  range.rangeStart.getTime() +
                    (bucket + 1) * range.bucketMs -
                    1,
                  range.rangeEnd.getTime()
                )
              );
        return {
          bucket,
          start,
          end,
          info: 0,
          warning: 0,
          error: 0,
        };
      });

      for (const row of rows) {
        const idx = Math.min(Number(row.bucket), items.length - 1);
        const item = items[idx];
        if (!item) continue;
        const sev = row.severity;
        if (sev === "info" || sev === "warning" || sev === "error") {
          item[sev] += Number(row.count);
        }
      }

      const totals = items.reduce(
        (acc, item) => ({
          info: acc.info + item.info,
          warning: acc.warning + item.warning,
          error: acc.error + item.error,
        }),
        { info: 0, warning: 0, error: 0 }
      );

      return {
        rangeStart: range.rangeStart,
        rangeEnd: range.rangeEnd,
        bucketMs: range.bucketMs,
        items,
        totals,
        total: totals.info + totals.warning + totals.error,
      };
    }),

  listEvents: adminProcedure
    .input(panelEventLogListSchema.extend({ eventType }))
    .handler(async ({ input, context }) => {
      const { db } = context;
      const whereClause = buildEventConditions(input);
      const offset = getPaginationOffset({
        page: input.page,
        pageSize: input.limit,
      });

      const [totalRows, rows] = await Promise.all([
        db
          .select({ count: count() })
          .from(eventLogs)
          .leftJoin(user, eq(eventLogs.userId, user.id))
          .where(whereClause),
        db
          .select({
            id: eventLogs.id,
            eventType: eventLogs.eventType,
            source: eventLogs.source,
            severity: eventLogs.severity,
            summary: eventLogs.summary,
            ipAddress: eventLogs.ipAddress,
            userId: eventLogs.userId,
            userName: user.name,
            userEmail: user.email,
            targetType: eventLogs.targetType,
            targetId: eventLogs.targetId,
            metadata: eventLogs.metadata,
            createdAt: eventLogs.createdAt,
          })
          .from(eventLogs)
          .leftJoin(user, eq(eventLogs.userId, user.id))
          .where(whereClause)
          .orderBy(desc(eventLogs.createdAt), desc(eventLogs.id))
          .limit(input.limit)
          .offset(offset),
      ]);

      const enriched = rows.map((row) => {
        const meta = extractRequestMeta(row.metadata);
        return {
          ...row,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        };
      });

      return buildPaginationResult(enriched, getCountFromResult(totalRows), {
        page: input.page,
        pageSize: input.limit,
      });
    }),

  exportEventsCsv: adminProcedure
    .input(filterSchema)
    .handler(async ({ input, context }) => {
      const { db } = context;
      const whereClause = buildEventConditions(input);
      const rows = await db
        .select({
          id: eventLogs.id,
          createdAt: eventLogs.createdAt,
          eventType: eventLogs.eventType,
          severity: eventLogs.severity,
          source: eventLogs.source,
          summary: eventLogs.summary,
          userId: eventLogs.userId,
          userEmail: user.email,
          targetType: eventLogs.targetType,
          targetId: eventLogs.targetId,
          ipAddress: eventLogs.ipAddress,
          metadata: eventLogs.metadata,
        })
        .from(eventLogs)
        .leftJoin(user, eq(eventLogs.userId, user.id))
        .where(whereClause)
        .orderBy(desc(eventLogs.createdAt), desc(eventLogs.id))
        .limit(5000);

      const header = [
        "ID",
        "Timestamp (UTC)",
        "Event type",
        "Severity",
        "Source",
        "Summary",
        "User ID",
        "User email",
        "Target type",
        "Target ID",
        "IP address",
        "Request ID",
        "User agent",
        "Metadata (JSON)",
      ];
      const lines = [
        header.map(escapeCsvCell).join(","),
        ...rows.map((row) => {
          const meta = extractRequestMeta(row.metadata);
          return [
            row.id,
            row.createdAt ? new Date(row.createdAt).toISOString() : "",
            row.eventType,
            row.severity,
            row.source,
            row.summary ?? "",
            row.userId ?? "",
            row.userEmail ?? "",
            row.targetType ?? "",
            row.targetId ?? "",
            row.ipAddress ?? "",
            meta.requestId ?? "",
            meta.userAgent ?? "",
            row.metadata ?? "",
          ]
            .map(escapeCsvCell)
            .join(",");
        }),
      ];

      return {
        filename: `actnow-system-logs-${new Date().toISOString().slice(0, 10)}.csv`,
        csv: `\uFEFF${lines.join("\n")}`,
        count: rows.length,
      };
    }),

  cleanupEvents: adminProcedure
    .input(
      panelEventLogCleanupSchema.extend({
        eventTypes: z
          .array(z.enum(EVENT_TYPES))
          .max(EVENT_TYPES.length)
          .default([]),
      })
    )
    .handler(async ({ input, context }) => {
      const { db, session } = context;
      const cutoff = new Date(Date.now() - input.olderThanDays * 86_400_000);
      const { severities, sources, eventTypes } = input;
      const result = await db
        .delete(eventLogs)
        .where(
          and(
            lt(eventLogs.createdAt, cutoff),
            severities.length
              ? inArray(eventLogs.severity, severities)
              : undefined,
            sources.length ? inArray(eventLogs.source, sources) : undefined,
            eventTypes.length
              ? inArray(eventLogs.eventType, eventTypes)
              : undefined
          )
        )
        .run();
      const deletedCount = result.meta.changes;

      await recordEventLog(db, {
        eventType: "ADMIN_ACTION",
        source: "panel",
        severity: "warning",
        userId: session.user.id,
        targetType: "event_logs",
        summary: `Deleted ${deletedCount} event logs older than ${input.olderThanDays} days`,
        metadata: {
          olderThanDays: input.olderThanDays,
          cutoffDate: cutoff.toISOString(),
          severities,
          sources: input.sources,
          eventTypes,
          deletedCount,
        },
      });

      return {
        deletedCount,
        cutoffDate: cutoff.toISOString(),
      };
    }),

  deleteEvents: adminProcedure
    .input(panelEventLogDeleteSchema)
    .handler(async ({ input, context }) => {
      const { db, session } = context;
      const uniqueIds = [...new Set(input.ids)];
      const result = await db
        .delete(eventLogs)
        .where(inArray(eventLogs.id, uniqueIds))
        .run();
      const deletedCount = result.meta.changes;

      await recordEventLog(db, {
        eventType: "ADMIN_ACTION",
        source: "panel",
        severity: "info",
        userId: session.user.id,
        summary: `Deleted ${deletedCount} selected event logs`,
        targetType: "event_logs",
        metadata: { requestedCount: uniqueIds.length, deletedCount },
      });

      return { deletedCount };
    }),
};
