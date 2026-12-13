import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import z from "zod";
import { VerifyEmailInvalid } from "@/components/features/app/auth/verify-email-invalid";
import { VerifyEmailSuccess } from "@/components/features/app/auth/verify-email-success";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { createPageMeta } from "@/lib/seo";

const searchSchema = z.object({
  token: z.string().regex(/^\d{6}$/),
  purpose: z
    .enum(["sign-in", "email-verification"])
    .default("email-verification"),
  email: z.email(),
});

const verifyEmailMeta = createPageMeta({
  title: "Verify Email",
  description: "Verify your email address for your Actnow account.",
  url: "/verify-email",
  noIndex: true,
});

export const Route = createFileRoute("/(auth)/verify-email")({
  validateSearch: searchSchema,
  component: RouteComponent,
  errorComponent: VerifyEmailInvalid,
  head: () => ({
    meta: verifyEmailMeta.meta,
    links: verifyEmailMeta.links,
  }),
});

function RouteComponent() {
  const { email, purpose, token } = Route.useSearch();
  const [status, setStatus] = useState<
    "ready" | "pending" | "success" | "invalid"
  >("ready");

  // Don't consume one-time codes on preload or when email clients scan links.
  const verify = async () => {
    setStatus("pending");
    try {
      const body = { email, otp: token };
      const { error } =
        purpose === "sign-in"
          ? await authClient.signIn.emailOtp(body)
          : await authClient.emailOtp.verifyEmail(body);
      if (!error) {
        setStatus("success");
      } else if (error.code === "INVALID_OTP" || error.code === "OTP_EXPIRED") {
        setStatus("invalid");
      } else {
        toast.error(error.message || "Unable to verify email");
        setStatus("ready");
      }
    } catch {
      toast.error("Unable to verify email. Please try again.");
      setStatus("ready");
    }
  };

  if (status === "success") return <VerifyEmailSuccess />;
  if (status === "invalid")
    return <VerifyEmailInvalid email={email} purpose={purpose} />;

  return (
    <div className="w-full max-w-sm">
      <h1 className="mb-1 text-2xl">Verify email</h1>
      <p className="mb-8 text-secondary-foreground">
        Sign in to Actnow as {email}.
      </p>
      <Button
        className="w-full"
        disabled={status === "pending"}
        onClick={verify}
      >
        {status === "pending" ? "Verifying..." : "Verify and sign in"}
      </Button>
    </div>
  );
}
