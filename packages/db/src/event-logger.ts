import { nanoid } from "nanoid";
import type { DbType } from "./index";
import {
  type EventSeverity,
  type EventSource,
  type EventType,
  eventLogs,
} from "./schema/events";

export interface RecordEventLogInput {
  eventType: EventType;
  source?: EventSource;
  severity?: EventSeverity;
  summary?: string | null;
  ipAddress?: string | null;
  userId?: string | null;
  targetId?: string | null;
  targetType?: string | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * Safely writes an operational or audit event into `event_logs`.
 * Never throws so callers (auth, billing, admin) remain resilient.
 */
export async function recordEventLog(
  database: DbType,
  input: RecordEventLogInput
): Promise<string | null> {
  const id = nanoid();
  try {
    await database.insert(eventLogs).values({
      id,
      eventType: input.eventType,
      source: input.source ?? "web",
      severity:
        input.severity ??
        (input.eventType === "SYSTEM_ERROR"
          ? "error"
          : input.eventType === "SYSTEM_WARNING"
            ? "warning"
            : "info"),
      summary: input.summary ?? null,
      ipAddress: input.ipAddress ?? null,
      userId: input.userId ?? null,
      targetId: input.targetId ?? null,
      targetType: input.targetType ?? null,
      metadata: input.metadata ?? null,
    });
    return id;
  } catch (error) {
    console.warn("[recordEventLog] failed to write event log:", error);
    return null;
  }
}
