import {
  handleStripeWebhookEvent,
  stripeWebhookSchema,
  type StripeWebhookEvent,
  verifyStripeSignature,
} from "@actnow/api/services/billing-sync";
import { getEnvValue } from "@actnow/common/runtime-env";
import { createDb } from "@actnow/db";
import { createFileRoute } from "@tanstack/react-router";

async function handleStripeWebhook({ request }: { request: Request }) {
  const webhookSecret = getEnvValue("STRIPE_WEBHOOK_SECRET");
  if (!webhookSecret) {
    return Response.json(
      { error: "STRIPE_WEBHOOK_SECRET is not configured" },
      { status: 503 }
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return Response.json(
      { error: "Missing stripe-signature header" },
      { status: 400 }
    );
  }

  const rawBody = await request.text();
  const isValid = await verifyStripeSignature(
    rawBody,
    signature,
    webhookSecret
  );
  if (!isValid) {
    return Response.json(
      { error: "Invalid Stripe webhook signature" },
      { status: 400 }
    );
  }

  let event: StripeWebhookEvent;
  try {
    event = stripeWebhookSchema.parse(JSON.parse(rawBody));
  } catch {
    return Response.json({ error: "Invalid webhook payload" }, { status: 400 });
  }

  try {
    const result = await handleStripeWebhookEvent(createDb(), event);
    return Response.json({ received: true, ...result }, { status: 200 });
  } catch (error) {
    console.error("Stripe webhook processing failed:", error);
    return Response.json(
      { error: "Failed to process Stripe webhook" },
      { status: 500 }
    );
  }
}

export const Route = createFileRoute("/api/webhooks/stripe")({
  server: {
    handlers: {
      POST: handleStripeWebhook,
    },
  },
});
