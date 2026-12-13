import {
  MANUAL_SUBSCRIPTION_DURATIONS,
  MANUAL_SUBSCRIPTION_PLANS,
  type ManualSubscriptionDuration,
  type ManualSubscriptionPlan,
} from "@actnow/common";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/formatters";
import {
  getPlanLabel,
  getProviderLabel,
  getSubscriptionStatusLabel,
} from "@/lib/subscription";
import type { UserRow } from "./columns";
import { useUserActions } from "./use-user-actions";

interface ManualSubscriptionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: UserRow;
}

const DURATION_LABELS: Record<ManualSubscriptionDuration, string> = {
  "7d": "7 days",
  "14d": "14 days",
  "30d": "30 days",
  "90d": "90 days",
  "1y": "1 year (365 days)",
  lifetime: "Lifetime",
};

const QUICK_REASONS = [
  "Early access trial",
  "Partner access",
  "Service credit",
  "Internal testing",
] as const;

export function ManualSubscriptionDialog({
  open,
  onOpenChange,
  user,
}: ManualSubscriptionDialogProps) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      {open && (
        <ManualSubscriptionForm
          key={user.id}
          user={user}
          onOpenChange={onOpenChange}
        />
      )}
    </Dialog>
  );
}

function ManualSubscriptionForm({
  onOpenChange,
  user,
}: Omit<ManualSubscriptionDialogProps, "open">) {
  const actions = useUserActions();
  const { manual, natural } = user.subscription;
  const [plan, setPlan] = useState<ManualSubscriptionPlan>(
    manual.plan === "PRO_PLUS" ? "PRO_PLUS" : "PRO"
  );
  const [duration, setDuration] = useState<ManualSubscriptionDuration>(
    manual.cycle === "lifetime" ? "lifetime" : "30d"
  );
  const [reason, setReason] = useState("");
  const canRevoke = manual.isActive;
  const trimmedReason = reason.trim();
  const isSubmitting = actions.setManualSubscription.isPending;

  const handleSubmit = (action: "GRANT" | "REVOKE") => {
    if (!trimmedReason || isSubmitting) return;
    actions.setManualSubscription.mutate(
      {
        userId: user.id,
        action,
        plan: action === "GRANT" ? plan : undefined,
        duration: action === "GRANT" ? duration : undefined,
        reason: trimmedReason,
      },
      {
        onSuccess: () => onOpenChange(false),
      }
    );
  };

  return (
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>Manage subscription</DialogTitle>
        <DialogDescription>
          Grant or revoke access for <strong>{user.name || user.email}</strong>.
          Paid subscriptions are unchanged. Each change is logged.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-3 rounded-xl border bg-muted/20 p-3.5 text-sm sm:grid-cols-3">
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">Paid subscription</p>
          <p className="font-medium">
            {natural.status === "FREE"
              ? "None"
              : `${getPlanLabel(natural.plan)} · ${getSubscriptionStatusLabel(natural.status)}`}
          </p>
          <p className="text-muted-foreground text-xs">
            Provider: {getProviderLabel(natural.provider)}
          </p>
          <p className="text-muted-foreground text-xs">
            Ends: {formatDateTime(natural.periodEnd, "—")}
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <p className="text-muted-foreground text-xs">Manual grant</p>
            {manual.isActive && (
              <Badge className="px-1.5 py-0 text-[10px]" variant="default">
                Active
              </Badge>
            )}
            {manual.status === "EXPIRED" && (
              <Badge className="px-1.5 py-0 text-[10px]" variant="outline">
                Expired
              </Badge>
            )}
          </div>
          <p className="font-medium">
            {manual.isActive ? getPlanLabel(manual.plan) : "No active grant"}
          </p>
          <p className="text-muted-foreground text-xs">
            Ends:{" "}
            {manual.isActive && manual.cycle === "lifetime"
              ? "Lifetime"
              : formatDateTime(manual.periodEnd, "—")}
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">Effective access</p>
          <p className="font-medium">
            {getPlanLabel(user.subscription.plan)}
            {user.subscription.status !== "FREE" &&
              ` · ${getSubscriptionStatusLabel(user.subscription.status)}`}
          </p>
          <p className="text-muted-foreground text-xs">
            Source: {getProviderLabel(user.subscription.provider)}
          </p>
          <p className="text-muted-foreground text-xs">
            Ends:{" "}
            {user.subscription.cycle === "lifetime"
              ? "Lifetime"
              : formatDateTime(user.subscription.periodEnd, "—")}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="manual-sub-plan">Plan</Label>
          <Select
            onValueChange={(value) => {
              if (value) setPlan(value as ManualSubscriptionPlan);
            }}
            value={plan}
          >
            <SelectTrigger className="w-full" id="manual-sub-plan">
              <SelectValue>{getPlanLabel(plan)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {MANUAL_SUBSCRIPTION_PLANS.map((option) => (
                <SelectItem key={option} value={option}>
                  {getPlanLabel(option)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="manual-sub-duration">Duration</Label>
          <Select
            onValueChange={(value) => {
              if (value) setDuration(value as ManualSubscriptionDuration);
            }}
            value={duration}
          >
            <SelectTrigger className="w-full" id="manual-sub-duration">
              <SelectValue>{DURATION_LABELS[duration]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {MANUAL_SUBSCRIPTION_DURATIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {DURATION_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor="manual-sub-reason">
            Reason (required for audit log)
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((preset) => (
              <Button
                className="h-6 px-2 text-xs"
                key={preset}
                onClick={() => setReason(preset)}
                size="xs"
                type="button"
                variant="outline"
              >
                {preset}
              </Button>
            ))}
          </div>
        </div>
        <Textarea
          id="manual-sub-reason"
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Why are you granting or revoking access?"
          rows={3}
          value={reason}
        />
        {manual.isActive &&
          manual.cycle === "lifetime" &&
          duration !== "lifetime" && (
            <p className="text-destructive text-xs">
              This will replace a lifetime grant with a time-limited one.
            </p>
          )}
        {manual.isActive &&
          manual.periodEnd &&
          manual.plan === plan &&
          duration !== "lifetime" && (
            <p className="text-muted-foreground text-xs">
              This grant extends the current expiration date.
            </p>
          )}
      </div>

      <DialogFooter className="gap-2 sm:justify-between">
        <Button
          disabled={!trimmedReason || isSubmitting || !canRevoke}
          onClick={() => handleSubmit("REVOKE")}
          type="button"
          variant="destructive"
        >
          Revoke grant
        </Button>
        <div className="flex items-center gap-2">
          <Button
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
          <Button
            disabled={!trimmedReason || isSubmitting}
            onClick={() => handleSubmit("GRANT")}
            type="button"
          >
            {isSubmitting ? "Saving..." : "Grant access"}
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}
