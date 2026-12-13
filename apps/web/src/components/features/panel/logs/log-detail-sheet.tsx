import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatDateTime } from "@/lib/formatters";
import { EVENT_TYPE_LABELS, SEVERITY_LABELS, SOURCE_LABELS } from "./constants";

export interface EventLogRecord {
  id: string;
  eventType: string;
  source: string;
  severity: string;
  summary: string | null;
  ipAddress: string | null;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  targetType: string | null;
  targetId: string | null;
  requestId: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date | string;
}

function severityVariant(
  severity: string
): "destructive" | "secondary" | "outline" {
  if (severity === "error") return "destructive";
  if (severity === "warning") return "secondary";
  return "outline";
}

function MetaField({
  label,
  value,
  mono = false,
}: {
  label: string;
  value?: string | null;
  mono?: boolean;
}) {
  return (
    <div className="space-y-1 rounded-lg border bg-muted/25 px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div
        className={`break-all text-xs font-medium ${mono ? "font-mono" : ""}`}
      >
        {value || "—"}
      </div>
    </div>
  );
}

export function LogDetailSheet({
  log,
  onOpenChange,
}: {
  log: EventLogRecord | null;
  onOpenChange: (open: boolean) => void;
}) {
  const formattedJson = log ? JSON.stringify(log, null, 2) : "";

  const handleCopyJson = async () => {
    if (!formattedJson) return;
    try {
      await navigator.clipboard.writeText(formattedJson);
      toast.success("Log JSON copied");
    } catch {
      toast.error("Unable to copy. Select and copy the text manually.");
    }
  };

  return (
    <Sheet onOpenChange={onOpenChange} open={Boolean(log)}>
      <SheetContent className="w-full sm:max-w-2xl" side="right">
        <SheetHeader className="border-b pb-3">
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <SheetTitle>Event details</SheetTitle>
            {log ? (
              <Badge variant={severityVariant(log.severity)}>
                {SEVERITY_LABELS[log.severity] ?? log.severity}
              </Badge>
            ) : null}
          </div>
          <SheetDescription>
            {log
              ? `${EVENT_TYPE_LABELS[log.eventType] ?? log.eventType} · ${formatDateTime(log.createdAt)}`
              : ""}
          </SheetDescription>
        </SheetHeader>

        {log ? (
          <ScrollArea className="h-[calc(100vh-8rem)] px-4 pb-6">
            <div className="space-y-4">
              <div className="rounded-lg border bg-card p-3">
                <div className="mb-1 text-muted-foreground text-xs">
                  Summary
                </div>
                <p className="text-sm leading-relaxed">
                  {log.summary || "No summary"}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <MetaField label="Event ID" mono value={log.id} />
                <MetaField
                  label="Source"
                  value={`${SOURCE_LABELS[log.source] ?? log.source} (${log.source})`}
                />
                <MetaField
                  label="User"
                  value={
                    log.userEmail
                      ? `${log.userName ? `${log.userName} · ` : ""}${log.userEmail}`
                      : log.userId
                  }
                />
                <MetaField label="User ID" mono value={log.userId} />
                <MetaField label="IP address" mono value={log.ipAddress} />
                <MetaField label="Request ID" mono value={log.requestId} />
                <MetaField label="Target type" mono value={log.targetType} />
                <MetaField label="Target ID" mono value={log.targetId} />
              </div>

              {log.userAgent ? (
                <MetaField label="User-Agent" mono value={log.userAgent} />
              ) : null}

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm">Full JSON payload</span>
                  <Button
                    onClick={() => void handleCopyJson()}
                    size="xs"
                    variant="outline"
                  >
                    <span className="i-hugeicons-copy-01 size-3.5" />
                    Copy JSON
                  </Button>
                </div>
                <pre className="max-h-96 overflow-auto rounded-lg border bg-muted/50 p-3.5 font-mono text-xs leading-relaxed">
                  {formattedJson}
                </pre>
              </div>
            </div>
          </ScrollArea>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
