import { readReferralCookie } from "@actnow/common/referral";
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
  useLocation,
} from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import {
  createJsonLdScript,
  createOrganizationSchema,
  createWebSiteSchema,
} from "@/lib/json-ld";
import { authClient } from "@/lib/auth-client";
import { client, type orpc } from "@/lib/orpc";
import { createPageMeta } from "@/lib/seo";
import appCss from "../index.css?url";

export interface RouterAppContext {
  orpc: typeof orpc;
  queryClient: QueryClient;
}

const defaultMeta = createPageMeta();
const organizationSchema = createOrganizationSchema();
const websiteSchema = createWebSiteSchema();

export const Route = createRootRouteWithContext<RouterAppContext>()({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      ...defaultMeta.meta,
    ],
    links: [
      {
        rel: "icon",
        type: "image/svg+xml",
        href: "/favicon.svg",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      ...defaultMeta.links,
    ],
    scripts: [
      createJsonLdScript(organizationSchema),
      createJsonLdScript(websiteSchema),
    ],
  }),

  component: RootDocument,
});

function ReferralAttribution() {
  const { data: session } = authClient.useSession();
  const userId = session?.user.id;
  const location = useLocation({ select: (state) => state.href });
  const attempted = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    // Only /r/:code sets this cookie. Do not trust arbitrary ?ref= parameters.
    let touch;
    try {
      touch = readReferralCookie(document.cookie);
    } catch {
      return; // Storage is blocked in some browsing contexts.
    }
    if (!touch) return;
    const key = `${userId}:${touch.linkId}`;
    if (attempted.current === key) return;
    attempted.current = key;
    void client.app.referral.claimAttribution(touch).catch(() => {
      // Retry on the next navigation after a transient failure.
      if (attempted.current === key) attempted.current = null;
    });
  }, [userId, location]);

  return null;
}

function RootDocument() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="min-h-screen">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <ReferralAttribution />
          <Outlet />
          <Toaster richColors />
        </ThemeProvider>

        <Scripts />
      </body>
    </html>
  );
}
