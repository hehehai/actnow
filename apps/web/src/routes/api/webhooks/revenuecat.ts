import {
  constantTimeEqual,
  handleRevenueCatWebhookEvent,
  revenueCatWebhookSchema,
  type RevenueCatWebhookPayload,
} from "@actnow/api/services/billing-sync";
import { getEnvValue } from "@actnow/common/runtime-env";
import { createDb } from "@actnow/db";
import { createFileRoute } from "@tanstack/react-router";

async function handleRevenueCatWebhook({ request }: { request: Request }) {
  const expectedToken = getEnvValue("REVENUECAT_WEBHOOK_AUTH_TOKEN");
  if (!expectedToken) {
    return Response.json(
      { error: "REVENUECAT_WEBHOOK_AUTH_TOKEN is not configured" },
      { status: 503 }
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const providedToken = match?.[1] ?? "";

  if (!providedToken || !constantTimeEqual(providedToken, expectedToken)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: RevenueCatWebhookPayload;
  try {
    payload = revenueCatWebhookSchema.parse(await request.json());
  } catch {
    return Response.json({ error: "Invalid webhook payload" }, { status: 400 });
  }

  try {
    const result = await handleRevenueCatWebhookEvent(createDb(), payload);
    return Response.json({ received: true, ...result }, { status: 200 });
  } catch (error) {
    console.error("RevenueCat webhook processing failed:", error);
    return Response.json(
      { error: "Failed to process RevenueCat webhook" },
      { status: 500 }
    );
  }
}

export const Route = createFileRoute("/api/webhooks/revenuecat")({
  server: {
    handlers: {
      POST: handleRevenueCatWebhook,
    },
  },
});
