import { z } from "zod";
import { paginationSchema } from "./common";

// User list query
export const userListSchema = paginationSchema.extend({
  search: z.string().optional(),
  role: z.enum(["ADMIN", "USER"]).optional(),
  status: z.enum(["normal", "ban"]).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

// User create
export const userCreateSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.email("Invalid email"),
  role: z.enum(["ADMIN", "USER"]).default("USER"),
  image: z.url().nullable().optional(),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

// User update
export const userUpdateSchema = z.object({
  id: z.string(),
  name: z.string().min(1).optional(),
  email: z.email().optional(),
  role: z.enum(["ADMIN", "USER"]).optional(),
  image: z.url().nullable().optional(),
  password: z.string().min(8).optional(),
});

// User form schema (for client-side validation)
export const userFormSchema = z
  .object({
    name: z.string().min(1, "Name is required"),
    email: z.email("Invalid email"),
    role: z.enum(["ADMIN", "USER"]),
    image: z.url().nullable(),
    password: z.string(),
    mode: z.enum(["create", "edit"]),
  })
  .refine(
    (data) => {
      if (data.mode === "create") {
        return data.password && data.password.length >= 8;
      }
      return (
        !data.password ||
        data.password.length === 0 ||
        data.password.length >= 8
      );
    },
    {
      message: "Password must be at least 8 characters",
      path: ["password"],
    }
  );

export type UserFormData = z.infer<typeof userFormSchema>;

// User ban
export const userBanSchema = z.object({
  id: z.string(),
  reason: z.string().min(1, "Ban reason is required"),
  expiresAt: z.coerce.date().optional(),
});

// User ID schema
export const userIdSchema = z.object({
  id: z.string(),
});

// Batch delete users
export const userBatchDeleteSchema = z.object({
  ids: z.array(z.string()).min(1, "At least one user ID is required"),
});

// User list for filter dropdown (lightweight)
export const userListForFilterSchema = z.object({
  search: z.string().optional(),
  limit: z.number().min(1).max(50).default(20),
});

export const MANUAL_SUBSCRIPTION_PLANS = ["PRO", "PRO_PLUS"] as const;
export type ManualSubscriptionPlan = (typeof MANUAL_SUBSCRIPTION_PLANS)[number];

export const MANUAL_SUBSCRIPTION_DURATIONS = [
  "7d",
  "14d",
  "30d",
  "90d",
  "1y",
  "lifetime",
] as const;
export type ManualSubscriptionDuration =
  (typeof MANUAL_SUBSCRIPTION_DURATIONS)[number];

export const manualSubscriptionUpdateSchema = z
  .object({
    userId: z.string().min(1, "User ID is required"),
    action: z.enum(["GRANT", "REVOKE"]),
    plan: z.enum(MANUAL_SUBSCRIPTION_PLANS).optional(),
    duration: z.enum(MANUAL_SUBSCRIPTION_DURATIONS).optional(),
    reason: z
      .string()
      .trim()
      .min(1, "A reason is required")
      .max(500, "Reason cannot exceed 500 characters"),
  })
  .refine(
    (data) =>
      data.action !== "GRANT" || (Boolean(data.plan) && Boolean(data.duration)),
    {
      message: "Choose a plan and duration to grant a subscription",
      path: ["duration"],
    }
  );

export type ManualSubscriptionUpdate = z.infer<
  typeof manualSubscriptionUpdateSchema
>;

// ============ Post Schemas ============

export const postListSchema = paginationSchema.extend({
  search: z.string().optional(),
  status: z.enum(["all", "draft", "published"]).default("all"),
  sortBy: z.enum(["createdAt", "publishedAt"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  createdById: z.string().optional(),
});

export const postIdSchema = z.object({
  id: z.string(),
});

export const postBatchDeleteSchema = z.object({
  ids: z.array(z.string()).min(1, "At least one post ID is required"),
});

export const postAdminUpsertSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1, "Title is required").max(160),
  description: z.string().max(500).default(""),
  cover: z.url("Invalid cover URL").nullable().optional(),
  content: z.string().trim().min(1, "Content is required"),
  status: z.enum(["draft", "published"]).default("draft"),
});

// Type exports
export type UserList = z.infer<typeof userListSchema>;
export type UserCreate = z.infer<typeof userCreateSchema>;
export type UserUpdate = z.infer<typeof userUpdateSchema>;
export type UserBan = z.infer<typeof userBanSchema>;
export type UserBatchDelete = z.infer<typeof userBatchDeleteSchema>;
export type UserListForFilter = z.infer<typeof userListForFilterSchema>;
export type PostList = z.infer<typeof postListSchema>;
export type PostAdminUpsert = z.infer<typeof postAdminUpsertSchema>;
export type PostId = z.infer<typeof postIdSchema>;
export type PostBatchDelete = z.infer<typeof postBatchDeleteSchema>;

// ============ Dashboard Stat Schemas ============

export const DASHBOARD_PERIODS = ["7d", "30d", "90d"] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

export const dashboardPeriodSchema = z.object({
  period: z.enum(DASHBOARD_PERIODS).default("30d"),
});

// ============ System Log Schemas ============

export const PANEL_LOG_SOURCES = [
  "web",
  "api",
  "panel",
  "webhook",
  "system",
] as const;
export type PanelLogSource = (typeof PANEL_LOG_SOURCES)[number];

export const PANEL_LOG_SEVERITIES = ["info", "warning", "error"] as const;
export type PanelLogSeverity = (typeof PANEL_LOG_SEVERITIES)[number];

const severityInputSchema = z
  .enum(["info", "warn", "warning", "error"])
  .transform((val): PanelLogSeverity => (val === "warn" ? "warning" : val));

export const panelEventLogFilterSchema = z.object({
  search: z.string().trim().max(256).optional(),
  eventType: z.string().trim().optional(),
  source: z.enum(PANEL_LOG_SOURCES).optional(),
  severity: severityInputSchema.optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  rangeFrom: z.coerce.date().optional(),
  rangeTo: z.coerce.date().optional(),
});

export const panelEventLogListSchema = panelEventLogFilterSchema.extend({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(25),
});

export const panelEventLogTimelineSchema = panelEventLogFilterSchema.pick({
  search: true,
  eventType: true,
  source: true,
  severity: true,
  dateFrom: true,
  dateTo: true,
});

export const panelEventLogCleanupSchema = z.object({
  olderThanDays: z.number().int().min(1).max(3650),
  severities: z
    .array(severityInputSchema)
    .max(PANEL_LOG_SEVERITIES.length)
    .default([]),
  sources: z
    .array(z.enum(PANEL_LOG_SOURCES))
    .max(PANEL_LOG_SOURCES.length)
    .default([]),
  eventTypes: z.array(z.string().trim().min(1)).default([]),
});

export const panelEventLogDeleteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
});

export type PanelEventLogFilter = z.infer<typeof panelEventLogFilterSchema>;
export type PanelEventLogCleanup = z.infer<typeof panelEventLogCleanupSchema>;
