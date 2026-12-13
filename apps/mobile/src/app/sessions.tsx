import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Text } from "react-native";
import { Button, Card, Page } from "@/components/ui";
import { api } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { useTheme } from "@/lib/theme";

type Sessions = Awaited<ReturnType<typeof api.app.user.getSessions>>;

export default function SessionsScreen() {
  const { t } = usePreferences();
  const theme = useTheme();
  const [sessions, setSessions] = useState<Sessions | null>();
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    if (sessions !== undefined) return;
    const controller = new AbortController();
    const { signal } = controller;
    void api.app.user
      .getSessions(undefined, { signal })
      .catch(() => null)
      .then((data) => {
        if (signal.aborted) return;
        setSessions(data);
      });
    return () => controller.abort();
  }, [sessions]);

  function confirmRevoke(sessionId: string) {
    Alert.alert(
      t("Revoke session?", "撤销会话？"),
      t("This will sign you out of that session.", "该会话将退出登录。"),
      [
        { text: t("Cancel", "取消"), style: "cancel" },
        {
          text: t("Revoke", "撤销"),
          style: "destructive",
          onPress: async () => {
            setRevoking(sessionId);
            try {
              await api.app.user.revokeSession({ sessionId });
              setSessions(undefined);
            } catch {
              Alert.alert(
                t(
                  "Could not revoke the session. Try again.",
                  "撤销失败，请重试。"
                )
              );
            } finally {
              setRevoking(null);
            }
          },
        },
      ]
    );
  }

  return (
    <Page>
      {sessions === undefined ? (
        <ActivityIndicator color={theme.inkMuted} />
      ) : sessions === null ? (
        <Card>
          <Text style={{ color: theme.ink }}>
            {t("Could not load sessions.", "会话加载失败。")}
          </Text>
          <Button
            label={t("Retry", "重试")}
            variant="secondary"
            onPress={() => setSessions(undefined)}
          />
        </Card>
      ) : sessions.length === 0 ? (
        <Text style={{ color: theme.inkMuted }}>
          {t("No recent sessions.", "暂无近期会话。")}
        </Text>
      ) : (
        sessions.map((session) => (
          <Card key={session.id}>
            <Text style={{ color: theme.ink, fontSize: 16, fontWeight: "600" }}>
              {session.isCurrent
                ? t("Current session", "当前会话")
                : t("Other session", "其他会话")}
            </Text>
            {session.userAgent ? (
              <Text numberOfLines={2} style={{ color: theme.inkMuted }}>
                {session.userAgent}
              </Text>
            ) : null}
            <Text selectable style={{ color: theme.inkMuted }}>
              {session.ipAddress ? `${session.ipAddress} · ` : ""}
              {new Date(session.createdAt).toLocaleString(t("en", "zh-CN"))}
            </Text>
            {!session.isCurrent ? (
              <Button
                label={
                  revoking === session.id
                    ? t("Revoking…", "撤销中…")
                    : t("Revoke session", "撤销会话")
                }
                variant="secondary"
                disabled={revoking !== null}
                onPress={() => confirmRevoke(session.id)}
              />
            ) : null}
          </Card>
        ))
      )}
    </Page>
  );
}
