import type { PanelLogSeverity, PanelLogSource } from "@actnow/common";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { client, orpc } from "@/lib/orpc";
import {
  EVENT_TYPE_OPTIONS,
  EVENT_TYPE_LABELS,
  SEVERITY_LABELS,
  SOURCE_OPTIONS,
} from "./constants";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const PRESET_DAYS = [7, 30, 90, 180] as const;
const SEVERITY_VALUES: PanelLogSeverity[] = ["info", "warning", "error"];
const CLEANUP_SOURCE_OPTIONS = SOURCE_OPTIONS.filter(
  (s): s is { value: PanelLogSource; label: string } => s.value !== "ALL"
);

function toggleItem<T>(list: T[], value: T, checked: boolean): T[] {
  if (checked) return list.includes(value) ? list : [...list, value];
  return list.filter((item) => item !== value);
}

export function CleanupLogsDialog({
  open,
  onOpenChange,
  onCleaned,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCleaned?: () => void;
}) {
  const queryClient = useQueryClient();
  const [olderThanDays, setOlderThanDays] = useState("90");
  const [severities, setSeverities] = useState<PanelLogSeverity[]>([]);
  const [sources, setSources] = useState<PanelLogSource[]>([]);
  const [eventType, setEventType] =
    useState<(typeof EVENT_TYPE_OPTIONS)[number]["value"]>("ALL");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const parsedDays = Number(olderThanDays);
  const isDaysValid =
    Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 3650;

  const resetForm = () => {
    setOlderThanDays("90");
    setSeverities([]);
    setSources([]);
    setEventType("ALL");
  };

  const cleanupMutation = useMutation({
    mutationFn: () =>
      client.panel.logs.cleanupEvents({
        olderThanDays: parsedDays,
        severities,
        sources,
        eventTypes: eventType === "ALL" ? [] : [eventType],
      }),
    onSuccess: (res) => {
      toast.success(`Deleted ${res.deletedCount.toLocaleString()} events`);
      setConfirmOpen(false);
      onOpenChange(false);
      resetForm();
      void queryClient.invalidateQueries({ queryKey: orpc.panel.logs.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.panel.stat.key() });
      onCleaned?.();
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not clean up logs"
      );
    },
  });

  return (
    <>
      <Dialog
        onOpenChange={(nextOpen) => {
          onOpenChange(nextOpen);
          if (!nextOpen) resetForm();
        }}
        open={open}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Clean up old events</DialogTitle>
            <DialogDescription>
              Permanently delete old events and log this action. The current
              search and timeline filters do not apply.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            <div className="space-y-2">
              <Label htmlFor="cleanup-event-type">Event type</Label>
              <Select
                items={[...EVENT_TYPE_OPTIONS]}
                value={eventType}
                onValueChange={(value) => {
                  if (value) setEventType(value);
                }}
              >
                <SelectTrigger className="w-full" id="cleanup-event-type">
                  <SelectValue>{EVENT_TYPE_LABELS[eventType]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {EVENT_TYPE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cleanup-older-than-days">
                Delete events older than
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  className="w-28"
                  id="cleanup-older-than-days"
                  max={3650}
                  min={1}
                  onChange={(e) => setOlderThanDays(e.target.value)}
                  type="number"
                  value={olderThanDays}
                />
                <span className="text-muted-foreground text-sm">days</span>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_DAYS.map((days) => (
                    <Button
                      key={days}
                      onClick={() => setOlderThanDays(String(days))}
                      size="xs"
                      type="button"
                      variant={parsedDays === days ? "default" : "outline"}
                    >
                      {days} days
                    </Button>
                  ))}
                </div>
              </div>
              {!isDaysValid ? (
                <p className="text-rose-600 text-xs">
                  Enter a whole number between 1 and 3,650.
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>
                  Severity{" "}
                  <span className="font-normal text-muted-foreground">
                    (leave empty for all)
                  </span>
                </Label>
                {severities.length > 0 ? (
                  <Button
                    onClick={() => setSeverities([])}
                    size="xs"
                    type="button"
                    variant="ghost"
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-4 rounded-lg border p-3">
                {SEVERITY_VALUES.map((sev) => (
                  <Label
                    className="cursor-pointer font-normal text-sm"
                    key={sev}
                  >
                    <Checkbox
                      checked={severities.includes(sev)}
                      onCheckedChange={(checked) =>
                        setSeverities((prev) =>
                          toggleItem(prev, sev, checked === true)
                        )
                      }
                    />
                    {SEVERITY_LABELS[sev]}
                  </Label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>
                  Source{" "}
                  <span className="font-normal text-muted-foreground">
                    (leave empty for all)
                  </span>
                </Label>
                {sources.length > 0 ? (
                  <Button
                    onClick={() => setSources([])}
                    size="xs"
                    type="button"
                    variant="ghost"
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-2.5 rounded-lg border p-3">
                {CLEANUP_SOURCE_OPTIONS.map((opt) => (
                  <Label
                    className="cursor-pointer font-normal text-sm"
                    key={opt.value}
                  >
                    <Checkbox
                      checked={sources.includes(opt.value)}
                      onCheckedChange={(checked) =>
                        setSources((prev) =>
                          toggleItem(prev, opt.value, checked === true)
                        )
                      }
                    />
                    {opt.label}
                  </Label>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              onClick={() => {
                resetForm();
                onOpenChange(false);
              }}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              disabled={!isDaysValid}
              onClick={() => setConfirmOpen(true)}
              type="button"
              variant="destructive"
            >
              Review
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog onOpenChange={setConfirmOpen} open={confirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete old events?</AlertDialogTitle>
            <AlertDialogDescription>
              Delete{" "}
              {eventType === "ALL"
                ? "all events"
                : `“${EVENT_TYPE_LABELS[eventType]}” events`}{" "}
              older than <strong>{parsedDays} days</strong>
              {severities.length > 0
                ? ` with severity ${severities.map((s) => SEVERITY_LABELS[s]).join(" / ")}`
                : ""}
              {sources.length > 0 ? ` from ${sources.join(" / ")}` : ""}. This
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cleanupMutation.isPending}>
              Back
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={cleanupMutation.isPending}
              onClick={() => cleanupMutation.mutate()}
              variant="destructive"
            >
              {cleanupMutation.isPending ? "Deleting…" : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
