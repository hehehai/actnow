import { isSubscriptionEntitled, SubscriptionProvider } from "@actnow/common";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { z } from "zod";
import { client, orpc } from "@/lib/orpc";

export const checkoutSearchSchema = z.object({
  checkout: z.string().optional(),
  session_id: z.string().trim().min(1).max(200).optional().catch(undefined),
});

export function useEntitlement(userId?: string, sessionId?: string) {
  const queryClient = useQueryClient();
  const { data: receipt } = useQuery({
    queryKey: ["billing", "receipt", userId, sessionId],
    enabled: Boolean(userId && sessionId),
    queryFn: () =>
      client.app.billing.confirmCheckoutReceipt({ sessionId: sessionId ?? "" }),
    refetchInterval: ({ state }) =>
      state.data?.status === "pending" && state.dataUpdateCount < 5
        ? 2000
        : false,
  });

  // Stripe may return to the browser before its webhook reaches the app. Only
  // the server's entitlement, never the URL or receipt, grants plan access.
  const query = useQuery({
    ...orpc.app.billing.getEntitlement.queryOptions(),
    queryKey: [...orpc.app.billing.getEntitlement.key(), userId],
    enabled: Boolean(userId),
    refetchOnMount: "always",
    refetchInterval: ({ state }) => {
      if (receipt?.status !== "confirmed" || state.dataUpdateCount >= 6)
        return false;
      const synced = state.data?.subscriptions.some(
        (sub) =>
          sub.provider === SubscriptionProvider.STRIPE &&
          sub.plan === receipt.plan &&
          isSubscriptionEntitled(sub.status)
      );
      return synced ? false : 2000;
    },
  });

  useEffect(() => {
    if (receipt?.status === "confirmed" && query.data) {
      void queryClient.invalidateQueries({
        queryKey: orpc.app.user.getProfile.key(),
      });
    }
  }, [receipt?.status, query.data, queryClient]);

  return {
    data: userId ? query.data : undefined,
    isError: query.isError,
    refetch: query.refetch,
    checkoutConfirmed: receipt?.status === "confirmed",
  };
}

export function useStripePortal() {
  return useMutation({
    mutationFn: () =>
      client.app.billing.createStripePortal({
        returnUrl: `${window.location.origin}${window.location.pathname}`,
      }),
    onSuccess: ({ portalUrl }) => {
      window.location.href = portalUrl;
    },
  });
}
