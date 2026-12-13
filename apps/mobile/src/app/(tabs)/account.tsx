import { router } from "expo-router";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";
import { Button, Card, Page } from "@/components/ui";
import { usePreferences } from "@/lib/preferences";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

function Choice<T extends string>({
  label,
  items,
  value,
  select,
}: {
  label: string;
  items: [T, string][];
  value: T;
  select: (item: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: theme.ink, fontWeight: "600", fontSize: 16 }}>
        {label}
      </Text>
      <View
        style={{
          flexDirection: "row",
          gap: 4,
          padding: 4,
          borderRadius: 16,
          backgroundColor: theme.surfaceMuted,
        }}
      >
        {items.map(([id, name]) => (
          <Pressable
            key={id}
            accessibilityRole="radio"
            accessibilityState={{ checked: id === value }}
            onPress={() => select(id)}
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              minHeight: 44,
              borderRadius: 13,
              backgroundColor: id === value ? theme.surface : "transparent",
            }}
          >
            <Text
              style={{
                fontSize: 14,
                fontWeight: "500",
                color: id === value ? theme.ink : theme.inkMuted,
              }}
            >
              {name}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function Account() {
  const theme = useTheme();
  const { t, appearance, setAppearance, languageMode, setLanguage } =
    usePreferences();
  const { user, pending, error, entitlement, signOut } = useSession();
  const signOutLabel = t("Sign out", "退出登录");
  return (
    <Page>
      <Card>
        {user ? (
          <>
            <Text style={{ fontSize: 24, fontWeight: "700", color: theme.ink }}>
              {user.name}
            </Text>
            <Text style={{ color: theme.inkMuted }}>{user.email}</Text>
            <Button
              variant="secondary"
              label={t("Edit profile", "编辑资料")}
              onPress={() => router.push("/profile")}
            />
            <Button
              variant="secondary"
              label={t("Devices & sessions", "设备与会话")}
              onPress={() => router.push("/sessions")}
            />
          </>
        ) : pending ? (
          <ActivityIndicator color={theme.accent} />
        ) : (
          <>
            <Text style={{ color: theme.inkMuted }}>
              {error
                ? t(
                    "Account unavailable. Check your connection.",
                    "暂时无法获取账号信息，请检查网络。"
                  )
                : t(
                    "Use the same account on mobile and web.",
                    "在移动端和网页端使用同一个账号。"
                  )}
            </Text>
            <Button
              label={t("Sign in or join", "登录或注册")}
              onPress={() => router.push("/sign-in")}
            />
          </>
        )}
      </Card>
      <Button
        label={
          entitlement
            ? `${t("Subscription", "订阅")}  ·  ${entitlement.features.label}`
            : t("View plans", "查看订阅方案")
        }
        onPress={() => router.push("/paywall")}
      />
      <Card>
        <Choice
          label={t("Appearance", "外观")}
          value={appearance}
          select={setAppearance}
          items={[
            ["system", t("System", "跟随系统")],
            ["light", t("Light", "浅色")],
            ["dark", t("Dark", "深色")],
          ]}
        />
        <Choice
          label={t("Language", "语言")}
          value={languageMode}
          select={setLanguage}
          items={[
            ["system", t("System", "跟随系统")],
            ["en", "English"],
            ["zh", "中文"],
          ]}
        />
      </Card>
      {user && (
        <>
          <Button
            variant="secondary"
            label={t("Feedback", "意见反馈")}
            onPress={() => router.push("/feedback")}
          />
          <Button
            variant="danger"
            label={signOutLabel}
            onPress={() =>
              Alert.alert(
                signOutLabel,
                t("Sign out on this device?", "确认在此设备上退出？"),
                [
                  { text: t("Cancel", "取消"), style: "cancel" },
                  {
                    text: signOutLabel,
                    style: "destructive",
                    onPress: () =>
                      void signOut().catch(() =>
                        Alert.alert(
                          t(
                            "Sign out failed. Please try again.",
                            "退出失败，请重试。"
                          )
                        )
                      ),
                  },
                ]
              )
            }
          />
        </>
      )}
    </Page>
  );
}
