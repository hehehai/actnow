import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router/js-tabs";
import { usePreferences } from "@/lib/preferences";
import { useTheme } from "@/lib/theme";

export default function TabLayout() {
  const theme = useTheme();
  const { t } = usePreferences();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: theme.bg },
        headerTintColor: theme.ink,
        headerShadowVisible: false,
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
        },
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.inkMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("Home", "首页"),
          headerTitle: "Actnow",
          tabBarIcon: ({ size, focused }) => (
            <Ionicons
              name={focused ? "grid" : "grid-outline"}
              color={focused ? theme.accent : theme.inkMuted}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: t("Account", "我的"),
          tabBarIcon: ({ size, focused }) => (
            <Ionicons
              name={focused ? "person-circle" : "person-circle-outline"}
              color={focused ? theme.accent : theme.inkMuted}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}
