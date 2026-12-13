import { UserRole } from "@actnow/common";
import { expo } from "@better-auth/expo";
import type { BetterAuthOptions } from "better-auth";
import { admin } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { createEmailOtpPlugin } from "./email-otp";
import { createMagicLinkPlugin } from "./magic-link";

export function createAuthPlugins() {
  return [
    expo(),
    createEmailOtpPlugin(),
    createMagicLinkPlugin(),
    admin({
      defaultRole: UserRole.USER,
      adminRoles: [UserRole.ADMIN],
    }),
    // Must be last plugin
    tanstackStartCookies(),
  ] satisfies BetterAuthOptions["plugins"];
}
