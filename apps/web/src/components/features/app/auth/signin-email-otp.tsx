import { type SignInOtpFormData, signInOtpSchema } from "@actnow/common";
import { useForm } from "@tanstack/react-form";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { authClient } from "@/lib/auth-client";

interface SigninEmailOtpProps {
  onSubmit: (data: SignInOtpFormData) => void;
  submitButton?: React.ReactNode;
  modeButtons?: React.ReactNode;
}

export const SigninEmailOtp = ({
  onSubmit,
  submitButton,
  modeButtons,
}: SigninEmailOtpProps) => {
  const [otpSent, setOtpSent] = useState(false);
  const [sending, setSending] = useState(false);

  const form = useForm({
    validators: {
      onSubmit: signInOtpSchema.refine(
        (data) => !otpSent || /^\d{6}$/.test(data.otp),
        {
          path: ["otp"],
          message: "Enter your six-digit code",
        }
      ),
    },
    defaultValues: {
      email: "",
      otp: "",
    },
    onSubmit: async ({ value }) => {
      if (otpSent) onSubmit(value);
      else if (!sending) await handleSendOtp(value.email);
    },
  });

  const handleSendOtp = async (email: string) => {
    setSending(true);
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "sign-in",
      });

      if (error) {
        toast.error(error.message || "Failed to send verification code");
      } else {
        setOtpSent(true);
        toast.success("Verification code sent to your email");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to send verification code"
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
    >
      <FieldGroup>
        <form.Field name="email">
          {(field) => {
            const isInvalid =
              field.state.meta.isTouched && !field.state.meta.isValid;

            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel className="sr-only">Email</FieldLabel>
                <Input
                  aria-invalid={isInvalid}
                  autoComplete="email"
                  readOnly={sending || otpSent}
                  name={field.name}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder="Email"
                  type="email"
                  value={field.state.value}
                />
                {isInvalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            );
          }}
        </form.Field>

        {otpSent ? (
          <>
            <form.Field name="otp">
              {(field) => {
                const isInvalid =
                  field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel className="sr-only">
                      Verification Code
                    </FieldLabel>
                    <InputOTP
                      aria-invalid={isInvalid}
                      autoComplete="one-time-code"
                      maxLength={6}
                      name={field.name}
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      pattern={REGEXP_ONLY_DIGITS}
                      value={field.state.value}
                    >
                      <InputOTPGroup className="grow">
                        {[0, 1, 2].map((index) => (
                          <InputOTPSlot
                            className="grow"
                            index={index}
                            key={index}
                          />
                        ))}
                      </InputOTPGroup>
                      <InputOTPSeparator />
                      <InputOTPGroup className="grow">
                        {[3, 4, 5].map((index) => (
                          <InputOTPSlot
                            className="grow"
                            index={index}
                            key={index}
                          />
                        ))}
                      </InputOTPGroup>
                    </InputOTP>
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                );
              }}
            </form.Field>
            {submitButton}
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                form.setFieldValue("otp", "");
                setOtpSent(false);
              }}
            >
              Change email or request another code
            </Button>
          </>
        ) : (
          <form.Subscribe<string> selector={(state) => state.values.email}>
            {(email) => (
              <Button
                className="w-full"
                disabled={!email || sending}
                type="submit"
                variant="outline"
              >
                {sending ? "Sending..." : "Send Verification Code"}
              </Button>
            )}
          </form.Subscribe>
        )}
      </FieldGroup>

      {modeButtons}
    </form>
  );
};
