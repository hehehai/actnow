import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { PreferencesProvider, usePreferences } from "@/lib/preferences";
import { SessionProvider, useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

export default function Root() {
  return (
    <PreferencesProvider>
      <SessionProvider>
        <Navigation />
      </SessionProvider>
    </PreferencesProvider>
  );
}

function Navigation() {
  const theme = useTheme();
  const { user } = useSession();
  const { t } = usePreferences();
  return (
    <>
      <StatusBar style={theme.isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.bg },
          headerShadowVisible: false,
          headerTintColor: theme.ink,
          contentStyle: { backgroundColor: theme.bg },
          headerBackButtonDisplayMode: "minimal",
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="paywall"
          options={{ title: t("Subscription", "订阅") }}
        />
        <Stack.Protected guard={!user}>
          <Stack.Screen
            name="sign-in"
            options={{ title: t("Sign in", "登录") }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!!user}>
          <Stack.Screen
            name="profile"
            options={{ title: t("Edit profile", "编辑资料") }}
          />
          <Stack.Screen
            name="sessions"
            options={{ title: t("Devices", "登录设备") }}
          />
          <Stack.Screen
            name="feedback"
            options={{ title: t("Feedback", "意见反馈") }}
          />
        </Stack.Protected>
      </Stack>
    </>
  );
}
