import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Button, Card, Page } from "@/components/ui";
import { api } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

type Feed = Awaited<ReturnType<typeof api.app.post.list>>;

// Replace this screen with the product's own landing experience.
export default function Home() {
  const theme = useTheme();
  const { t } = usePreferences();
  const { user, entitlement } = useSession();
  const [feed, setFeed] = useState<Feed | null>();
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => {
    if (feed !== undefined) return;
    const controller = new AbortController();
    const { signal } = controller;
    void api.app.post
      .list({ limit: 10, sort: "latest" }, { signal })
      .catch(() => null)
      .then((result) => {
        if (!signal.aborted) setFeed(result);
      });
    return () => controller.abort();
  }, [feed]);
  return (
    <Page>
      <View
        style={{
          backgroundColor: theme.surfaceHero,
          borderRadius: 28,
          padding: 24,
          gap: 18,
        }}
      >
        <Ionicons name="flash" color={theme.accent} size={32} />
        <Text
          style={{
            fontSize: 32,
            letterSpacing: -1.1,
            color: theme.ink,
            fontWeight: "700",
          }}
        >
          {user
            ? t(`Hello, ${user.name}.`, `你好，${user.name}。`)
            : t("A place for your ideas.", "把灵感留在这里。")}
        </Text>
        {user ? (
          <Button
            label={`${t("Subscription", "我的订阅")}  ·  ${entitlement?.features.label ?? "…"}`}
            onPress={() => router.push("/paywall")}
          />
        ) : (
          <Button
            label={t("Sign in or join", "登录或注册")}
            onPress={() => router.push("/sign-in")}
          />
        )}
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ fontSize: 22, fontWeight: "700", color: theme.ink }}>
          {t("Latest posts", "最新内容")}
        </Text>
        <Pressable
          accessibilityLabel={t("Refresh", "刷新")}
          accessibilityRole="button"
          disabled={feed === undefined}
          onPress={() => setFeed(undefined)}
          style={{ padding: 12 }}
        >
          <Ionicons name="refresh" size={20} color={theme.inkMuted} />
        </Pressable>
      </View>
      {feed === undefined ? (
        <ActivityIndicator color={theme.accent} />
      ) : !feed ? (
        <Card>
          <Text style={{ color: theme.inkMuted }}>
            {t(
              "Can't reach the server. Check your connection or the API URL.",
              "暂时无法连接服务器，请检查网络或 API 地址。"
            )}
          </Text>
          <Button
            variant="secondary"
            label={t("Try again", "重试")}
            onPress={() => setFeed(undefined)}
          />
        </Card>
      ) : !feed.items.length ? (
        <Card>
          <Text style={{ color: theme.inkMuted }}>
            {t(
              "Published posts will appear here.",
              "发布后的内容会出现在这里。"
            )}
          </Text>
        </Card>
      ) : (
        feed.items.map(({ post, author }) => {
          const open = expanded === post.id;
          return (
            <Pressable
              key={post.id}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              onPress={() => setExpanded(open ? null : post.id)}
            >
              <Card>
                <Text style={{ color: theme.inkMuted, fontSize: 13 }}>
                  {author?.name ?? "Actnow"} ·{" "}
                  {new Date(
                    post.publishedAt ?? post.createdAt
                  ).toLocaleDateString()}
                </Text>
                <Text
                  style={{ fontSize: 19, color: theme.ink, fontWeight: "600" }}
                >
                  {post.title}
                </Text>
                <Text
                  style={{
                    fontSize: 16,
                    lineHeight: 24,
                    color: theme.inkMuted,
                  }}
                  numberOfLines={open ? undefined : 3}
                >
                  {open ? post.content : post.description || post.content}
                </Text>
                <Text style={{ color: theme.ink, fontWeight: "600" }}>
                  {open
                    ? t("Collapse ↑", "收起 ↑")
                    : t("Read more ↓", "展开 ↓")}
                </Text>
              </Card>
            </Pressable>
          );
        })
      )}
    </Page>
  );
}
