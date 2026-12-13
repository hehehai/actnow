import {
  isSubscriptionEntitled,
  isTrialEligiblePlan,
  SubscriptionCycle,
  SubscriptionPlan,
  SubscriptionProvider,
} from "@actnow/common";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { useState } from "react";
import { SubscriptionStatusBadge } from "@/components/features/common/subscription/subscription-status-badge";
import {
  checkoutSearchSchema,
  useEntitlement,
  useStripePortal,
} from "@/components/features/common/subscription/use-billing";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/lib/formatters";
import { client } from "@/lib/orpc";
import { createPageMeta } from "@/lib/seo";
import {
  BILLING_CYCLE_OPTIONS,
  type BillingCycleId,
  getBillingCycleLabel,
  getPlanBenefits,
  getPlanLabel,
  getStripePriceKey,
  PLAN_DESCRIPTIONS,
  type StripePriceKey,
} from "@/lib/subscription";
import { cn } from "@/lib/utils";

const pricingMeta = createPageMeta({
  title: "Pricing",
  description:
    "Compare Actnow Free, Pro, and Pro+ plans for public and private posts.",
  url: "/prices",
});

export const Route = createFileRoute("/(app)/prices")({
  validateSearch: checkoutSearchSchema,
  component: PricingPage,
  head: () => ({
    meta: pricingMeta.meta,
    links: pricingMeta.links,
  }),
});

function PricingPage() {
  const { session } = Route.useRouteContext();
  const { session_id: sessionId } = Route.useSearch();
  const [billingCycle, setBillingCycle] = useState<BillingCycleId>(
    SubscriptionCycle.MONTHLY
  );
  const [withTrial, setWithTrial] = useState(true);
  const {
    data: entitlement,
    checkoutConfirmed,
    isError,
    refetch,
  } = useEntitlement(session?.id, sessionId);
  const portalMutation = useStripePortal();
  const checkoutMutation = useMutation({
    mutationFn: ({
      priceKey,
      applyTrial,
    }: {
      priceKey: StripePriceKey;
      applyTrial: boolean;
    }) => {
      const pricesUrl = `${window.location.origin}/prices`;
      return client.app.billing.createStripeCheckout({
        priceKey,
        withTrial: applyTrial,
        successUrl: `${pricesUrl}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: pricesUrl,
      });
    },
    onSuccess: ({ checkoutUrl }) => {
      window.location.href = checkoutUrl;
    },
  });

  const currentPlan = entitlement?.plan;
  const hasActiveStripe =
    entitlement?.subscriptions.some(
      (sub) =>
        sub.provider === SubscriptionProvider.STRIPE &&
        isSubscriptionEntitled(sub.status)
    ) ||
    (entitlement?.provider === SubscriptionProvider.STRIPE &&
      isSubscriptionEntitled(entitlement.status));
  const hasPaidPlan = currentPlan && currentPlan !== SubscriptionPlan.FREE;
  const awaitingSync = checkoutConfirmed && !hasActiveStripe;
  const isTrialEligible =
    !session ||
    (!hasPaidPlan && !awaitingSync && entitlement?.eligibleForTrial === true);

  return (
    <div className="container mx-auto max-w-5xl px-4 pt-12 pb-20 sm:pt-16">
      <div className="mx-auto max-w-xl text-center">
        <h1 className="text-balance font-medium text-4xl tracking-tight sm:text-5xl">
          Pricing
        </h1>
        <p className="mt-3 text-muted-foreground text-sm sm:text-base">
          Choose a plan for your posts. Review prices in Stripe before you
          subscribe.
        </p>
        {checkoutConfirmed && (
          <output className="mt-4 block rounded-xl bg-brand-muted p-3 text-sm text-brand-strong">
            {awaitingSync
              ? "Stripe confirmed your checkout. Your plan may take a moment to update."
              : "Stripe confirmed your checkout. Your subscription is active."}
          </output>
        )}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <div className="inline-flex items-center rounded-full border border-border bg-card p-1 shadow-[var(--shadow-card)]">
            {BILLING_CYCLE_OPTIONS.map((tab) => {
              const active = billingCycle === tab.id;
              return (
                <button
                  aria-pressed={active}
                  className={cn(
                    "relative inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  key={tab.id}
                  onClick={() => setBillingCycle(tab.id)}
                  type="button"
                >
                  {active ? (
                    <motion.span
                      className="absolute inset-0 rounded-full bg-primary"
                      layoutId="billing-cycle-pill"
                      transition={{
                        type: "spring",
                        stiffness: 460,
                        damping: 34,
                      }}
                    />
                  ) : null}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
          {isTrialEligible && (
            <label
              htmlFor="pro-trial"
              className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground"
            >
              <Switch
                id="pro-trial"
                checked={withTrial}
                onCheckedChange={setWithTrial}
              />
              <span>3-day Pro trial</span>
            </label>
          )}
        </div>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-3 lg:items-stretch">
        {Object.values(SubscriptionPlan).map((plan) => {
          const isPro = plan === SubscriptionPlan.PRO;
          const cycle =
            plan === SubscriptionPlan.PRO_PLUS &&
            billingCycle === SubscriptionCycle.WEEKLY
              ? SubscriptionCycle.MONTHLY
              : billingCycle;
          const priceKey = getStripePriceKey(plan, cycle);
          const isCurrent = currentPlan === plan;
          const applyTrial =
            withTrial && isTrialEligible && isTrialEligiblePlan(plan);
          const pending =
            checkoutMutation.isPending &&
            checkoutMutation.variables.priceKey === priceKey;

          return (
            <motion.div
              className={cn(
                "flex flex-col justify-between rounded-[28px] border p-7 transition-shadow",
                isPro
                  ? "border-brand-border bg-brand-subtle shadow-[var(--shadow-card-featured)]"
                  : "border-border bg-card shadow-[var(--shadow-card)]"
              )}
              key={plan}
              whileHover={{ y: -2 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-2xl font-medium tracking-tight">
                    {getPlanLabel(plan)}
                  </h2>
                  {isCurrent && (
                    <SubscriptionStatusBadge status={entitlement?.status} />
                  )}
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {PLAN_DESCRIPTIONS[plan]}
                </p>
                <p className="mt-5 font-medium text-lg">
                  {priceKey ? `Billed ${cycle}` : "$0"}
                </p>
                <ul className="mt-6 space-y-3">
                  {getPlanBenefits(plan).map((benefit) => (
                    <li
                      className="flex items-center gap-2.5 text-sm"
                      key={benefit}
                    >
                      <span
                        aria-hidden="true"
                        className="i-hugeicons-checkmark-circle-02 size-4 shrink-0 text-brand"
                      />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-8 space-y-2.5">
                {!session ? (
                  <Button
                    className="h-11 w-full rounded-full"
                    nativeButton={false}
                    render={<Link to={priceKey ? "/signin" : "/signup"} />}
                    variant={isPro ? "default" : "outline"}
                  >
                    {priceKey ? "Sign in to continue" : "Join free"}
                  </Button>
                ) : !entitlement ? (
                  <Button
                    className="h-11 w-full rounded-full"
                    disabled={!isError}
                    onClick={() => void refetch()}
                    variant="outline"
                  >
                    {isError ? "Retry loading plan" : "Loading plan…"}
                  </Button>
                ) : hasActiveStripe ? (
                  <Button
                    className="h-11 w-full rounded-full"
                    disabled={portalMutation.isPending}
                    onClick={() => portalMutation.mutate()}
                    variant={isCurrent ? "outline" : "default"}
                  >
                    {portalMutation.isPending
                      ? "Opening…"
                      : isCurrent || !priceKey
                        ? "Manage billing"
                        : "Switch plan"}
                  </Button>
                ) : hasPaidPlan || awaitingSync ? (
                  <Button
                    className="h-11 w-full rounded-full"
                    nativeButton={false}
                    render={<Link to="/account/subscription" />}
                    variant="outline"
                  >
                    {isCurrent ? "Current plan" : "Subscription details"}
                  </Button>
                ) : priceKey ? (
                  <Button
                    className="h-11 w-full rounded-full"
                    disabled={checkoutMutation.isPending}
                    onClick={() =>
                      checkoutMutation.mutate({ priceKey, applyTrial })
                    }
                  >
                    {pending
                      ? "Opening…"
                      : applyTrial
                        ? "Start 3-day trial"
                        : `View ${cycle} price`}
                  </Button>
                ) : (
                  <div className="flex h-11 items-center justify-center rounded-full border border-border text-sm text-muted-foreground">
                    Current plan
                  </div>
                )}
                {applyTrial && (
                  <p className="text-center text-xs text-muted-foreground">
                    Renews {cycle} after the trial unless canceled.
                  </p>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {session && entitlement && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4 text-sm shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="font-medium">
              Current plan: {getPlanLabel(currentPlan)}
            </span>
            <SubscriptionStatusBadge status={entitlement.status} />
            {entitlement.cycle && (
              <span>{getBillingCycleLabel(entitlement.cycle)}</span>
            )}
            {entitlement.currentPeriodEnd && (
              <span className="text-muted-foreground">
                Period ends {formatDateTime(entitlement.currentPeriodEnd)}
              </span>
            )}
          </div>
          <Link
            className="font-medium text-brand hover:underline"
            to="/account/subscription"
          >
            Subscription details
          </Link>
        </div>
      )}
    </div>
  );
}
