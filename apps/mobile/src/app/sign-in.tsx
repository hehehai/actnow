import { isRunningInExpoGo } from "expo";
import { useState } from "react";
import { Text } from "react-native";
import { Button, Card, Field, Page } from "@/components/ui";
import { auth } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

type Method = "email" | "password" | "code";
const providers = (["google", "github"] as const).filter(
  (key) =>
    !isRunningInExpoGo() &&
    (key === "google"
      ? process.env.EXPO_PUBLIC_GOOGLE_LOGIN
      : process.env.EXPO_PUBLIC_GITHUB_LOGIN) === "true"
);

export default function SignIn() {
  const { t, language } = usePreferences();
  const theme = useTheme();
  const { refreshSession, pending } = useSession();
  const [method, setMethod] = useState<Method>("email");
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const email = address.trim();
  const disabled = busy || pending;
  const fetchOptions = { headers: { "accept-language": language } };
  function changeMethod(next: Method) {
    setError("");
    setCode("");
    setPassword("");
    setMethod(next);
  }
  async function submit(provider?: "google" | "github") {
    if (disabled) return;
    setBusy(true);
    setError("");
    try {
      if (!provider && method === "email") {
        const result = await auth.emailOtp.sendVerificationOtp({
          email,
          type: "sign-in",
          fetchOptions,
        });
        if (result.error)
          setError(
            t(
              "Unable to send the code. Check your email address and try again.",
              "验证码发送失败，请检查邮箱地址后重试。"
            )
          );
        else changeMethod("code");
        return;
      }
      const result = provider
        ? await auth.signIn.social({
            provider,
            callbackURL: "/account",
            fetchOptions,
          })
        : method === "password"
          ? await auth.signIn.email({ email, password, fetchOptions })
          : await auth.signIn.emailOtp({ email, otp: code, fetchOptions });
      if (result.error) {
        setError(
          result.error.message ||
            t("Sign-in failed. Please try again.", "登录失败，请重试。")
        );
        return;
      }
      await refreshSession();
    } catch {
      setError(
        t(
          "Could not reach the server. Please try again.",
          "无法连接服务器，请稍后再试。"
        )
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page>
      <Text style={{ color: theme.ink, fontSize: 31, fontWeight: "700" }}>
        {method === "code"
          ? t("Check your inbox", "查看邮箱")
          : t("Welcome to Actnow", "欢迎使用 Actnow")}
      </Text>
      <Text style={{ fontSize: 16, lineHeight: 23, color: theme.inkMuted }}>
        {method === "code"
          ? t(
              `Enter the 6-digit code sent to ${email}.`,
              `输入发送到 ${email} 的 6 位验证码。`
            )
          : method === "email"
            ? t(
                "Use your email to sign in or create an account.",
                "用邮箱登录，首次验证后自动创建账号。"
              )
            : t(
                "Sign in with your existing password.",
                "使用已有账号的密码登录。"
              )}
      </Text>
      <Card>
        {method !== "code" && (
          <Field
            label={t("Email", "邮箱")}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            value={address}
            onChangeText={setAddress}
            editable={!disabled}
          />
        )}
        {method === "code" && (
          <Field
            label={t("Verification code", "验证码")}
            value={code}
            onChangeText={(s) => setCode(s.replace(/\D/g, ""))}
            maxLength={6}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            editable={!disabled}
          />
        )}
        {method === "password" && (
          <Field
            label={t("Password", "密码")}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            editable={!disabled}
          />
        )}
        {error && (
          <Text accessibilityRole="alert" style={{ color: theme.danger }}>
            {error}
          </Text>
        )}
        <Button
          label={
            busy
              ? t("Please wait…", "请稍候…")
              : method === "email"
                ? t("Send code", "发送验证码")
                : t("Sign in", "登录")
          }
          disabled={
            disabled ||
            !email.includes("@") ||
            (method === "password" && !password) ||
            (method === "code" && code.length !== 6)
          }
          onPress={() => void submit()}
        />
        <Button
          variant="secondary"
          disabled={disabled}
          label={
            method === "email"
              ? t("Use password", "使用密码")
              : method === "code"
                ? t("Change email or resend", "更换邮箱或重新发送")
                : t("Use email code", "使用验证码")
          }
          onPress={() =>
            changeMethod(method === "email" ? "password" : "email")
          }
        />
      </Card>
      {method !== "code" &&
        providers.map((provider) => {
          const name = provider === "github" ? "GitHub" : "Google";
          return (
            <Button
              key={provider}
              disabled={disabled}
              variant="secondary"
              label={t(`Continue with ${name}`, `使用 ${name} 登录`)}
              onPress={() => void submit(provider)}
            />
          );
        })}
    </Page>
  );
}
