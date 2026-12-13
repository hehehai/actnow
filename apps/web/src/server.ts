import {
  enforceEdgeRequestRateLimit,
  withSecurityHeaders,
} from "@actnow/common/rate-limit";
import { runWithRuntimeEnv } from "@actnow/common/runtime-env";
import { createDb, recordEventLog } from "@actnow/db";
import handler from "@tanstack/react-start/server-entry";
import {
  handleReferralShortLink,
  type ReferralEdgeContext,
} from "./lib/referral-redirect";
import {
  isUntrustedServerFunctionRequest,
  normalizeServerFunctionRequest,
  untrustedServerFunctionResponse,
} from "./lib/server-function-request";

export default {
  fetch(
    request: Request,
    env: Record<string, unknown>,
    ctx: ReferralEdgeContext
  ) {
    return runWithRuntimeEnv(env, async () => {
      if (isUntrustedServerFunctionRequest(request)) {
        return withSecurityHeaders(untrustedServerFunctionResponse(), request);
      }
      const req = normalizeServerFunctionRequest(request);
      const response =
        (await enforceEdgeRequestRateLimit(req)) ??
        (await handleReferralShortLink(req, env, ctx)) ??
        (await handler.fetch(req));
      const { pathname } = new URL(req.url);
      if (response.status >= 500 && env.DB) {
        // Keep secrets, request bodies, URL parameters and exception text out of the panel.
        const source = pathname.startsWith("/api/webhooks/")
          ? "webhook"
          : pathname.startsWith("/api/")
            ? "api"
            : "web";
        ctx.waitUntil?.(
          recordEventLog(createDb(), {
            eventType: "SYSTEM_ERROR",
            source,
            summary: `${req.method} ${source} request returned ${response.status}`,
            metadata: {
              status: response.status,
              requestId: req.headers.get("cf-ray"),
            },
          })
        );
      }
      const result = withSecurityHeaders(response, req);
      if (
        result.headers.has("set-cookie") ||
        req.headers.has("cookie") ||
        /^\/(api|_serverFn|panel|account|feedback)(?:\/|$)/u.test(pathname)
      ) {
        result.headers.set("cache-control", "private, no-store");
      }
      return result;
    });
  },
};
