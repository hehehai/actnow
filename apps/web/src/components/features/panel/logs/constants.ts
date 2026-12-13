import type { PanelLogSeverity, PanelLogSource } from "@actnow/common";

export const EVENT_TYPE_OPTIONS = [
  { value: "ALL", label: "All events" },
  { value: "USER_SIGNED_UP", label: "Sign-up" },
  { value: "USER_SIGNED_IN", label: "Sign-in" },
  { value: "SUBSCRIPTION_UPDATED", label: "Subscription updated" },
  { value: "ADMIN_ACTION", label: "Admin action" },
  { value: "FEEDBACK_SUBMITTED", label: "Feedback submitted" },
  { value: "SYSTEM_WARNING", label: "System warning" },
  { value: "SYSTEM_ERROR", label: "System error" },
  { value: "POST_LIKED", label: "Post liked" },
  { value: "POST_UNLIKED", label: "Post unliked" },
  { value: "POST_VIEWED", label: "Post viewed" },
] as const;

export const EVENT_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  EVENT_TYPE_OPTIONS.map((item) => [item.value, item.label])
);

export const SOURCE_OPTIONS: Array<{
  value: "ALL" | PanelLogSource;
  label: string;
}> = [
  { value: "ALL", label: "All sources" },
  { value: "web", label: "Web" },
  { value: "api", label: "API" },
  { value: "webhook", label: "Webhook" },
  { value: "panel", label: "Admin panel" },
  { value: "system", label: "System" },
];

export const SOURCE_LABELS: Record<string, string> = Object.fromEntries(
  SOURCE_OPTIONS.map((item) => [item.value, item.label])
);

export const SEVERITY_OPTIONS: Array<{
  value: "ALL" | PanelLogSeverity;
  label: string;
}> = [
  { value: "ALL", label: "All levels" },
  { value: "info", label: "Info" },
  { value: "warning", label: "Warning" },
  { value: "error", label: "Error" },
];

export const SEVERITY_LABELS: Record<string, string> = {
  ALL: "All levels",
  info: "Info",
  warning: "Warning",
  error: "Error",
};

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/csv;charset=utf-8;"
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
