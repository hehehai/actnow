import {
  isManualSubscriptionExpired,
  SubscriptionProvider,
} from "@actnow/common";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SubscriptionStatusBadge } from "@/components/features/common/subscription/subscription-status-badge";
import { useStripePortal } from "@/components/features/common/subscription/use-billing";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatDateTime } from "@/lib/formatters";
import { orpc } from "@/lib/orpc";
import {
  getBillingCycleLabel,
  getPlanBenefits,
  getPlanLabel,
  getProviderLabel,
  getSubscriptionStatusLabel,
} from "@/lib/subscription";

export function SubscriptionTab() {
  const {
    data: entitlement,
    isPending,
    refetch,
  } = useQuery({
    ...orpc.app.billing.getEntitlement.queryOptions(),
    refetchOnMount: "always",
  });
  const portalMutation = useStripePortal();

  if (isPending) {
    return (
      <p className="text-muted-foreground text-sm">Loading subscription…</p>
    );
  }
  if (!entitlement) {
    return (
      <Button onClick={() => void refetch()} variant="outline">
        Retry loading subscription
      </Button>
    );
  }

  const { plan, status, provider, cycle, currentPeriodEnd, subscriptions } =
    entitlement;
  const isStoreSubscription =
    provider === SubscriptionProvider.APPLE ||
    provider === SubscriptionProvider.GOOGLE;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h3 className="text-balance font-medium">Current Plan</h3>
          <p className="text-pretty text-muted-foreground text-sm">
            Review your posting limits and billing details.
          </p>
        </div>

        <Card>
          <CardHeader className="flex items-start justify-between gap-3 sm:flex-row">
            <div className="space-y-1">
              <CardTitle className="text-balance">
                {getPlanLabel(plan)}
              </CardTitle>
              <CardDescription className="text-pretty">
                {getPlanBenefits(plan).join(" · ")}
              </CardDescription>
            </div>
            <SubscriptionStatusBadge status={status} />
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <InfoRow label="Provider" value={getProviderLabel(provider)} />
            <InfoRow
              label="Status"
              value={getSubscriptionStatusLabel(status)}
            />
            <InfoRow
              label="Billing Cycle"
              value={getBillingCycleLabel(cycle)}
            />
            <InfoRow
              label="Current Period End"
              value={formatDateTime(currentPeriodEnd, "—")}
            />
            {isStoreSubscription && (
              <p className="pt-2 text-muted-foreground">
                Manage this subscription through {getProviderLabel(provider)}.
              </p>
            )}
            {provider === SubscriptionProvider.MANUAL && (
              <p className="pt-2 text-muted-foreground">
                This access was granted by an administrator and does not renew
                automatically.
              </p>
            )}
          </CardContent>
          <CardFooter className="flex flex-wrap gap-2">
            {entitlement.hasStripeCustomer && (
              <Button
                disabled={portalMutation.isPending}
                onClick={() => portalMutation.mutate()}
                variant="outline"
              >
                {portalMutation.isPending
                  ? "Opening…"
                  : "Manage Stripe billing"}
              </Button>
            )}
            <Button nativeButton={false} render={<Link to="/prices" />}>
              Compare plans
            </Button>
          </CardFooter>
        </Card>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-balance font-medium">Billing History</h3>
          <p className="text-pretty text-muted-foreground text-sm">
            Recent subscriptions and manual grants.
          </p>
        </div>

        <Card>
          <CardContent className="pt-6">
            {subscriptions.length > 0 ? (
              <div className="space-y-3">
                {subscriptions.map((sub) => (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                    key={sub.id}
                  >
                    <div className="space-y-1">
                      <p className="font-medium">
                        {getPlanLabel(sub.plan)} (
                        {getProviderLabel(sub.provider)})
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {formatDateTime(sub.updatedAt, "—")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">
                        {isManualSubscriptionExpired(sub)
                          ? "Expired"
                          : getSubscriptionStatusLabel(sub.status)}
                      </Badge>
                      <span className="font-medium tabular-nums">
                        {getBillingCycleLabel(sub.cycle)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                No billing history yet.
              </p>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}
