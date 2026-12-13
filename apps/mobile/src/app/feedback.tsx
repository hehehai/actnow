import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Button, Card, Field, Page } from "@/components/ui";
import { api } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { useTheme } from "@/lib/theme";

type FeedbackList = Awaited<ReturnType<typeof api.app.feedback.list>>;

export default function FeedbackScreen() {
  const { t } = usePreferences();
  const theme = useTheme();
  const [items, setItems] = useState<FeedbackList | null>();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (items !== undefined) return;
    const controller = new AbortController();
    const { signal } = controller;
    void api.app.feedback
      .list(undefined, { signal })
      .catch(() => null)
      .then((data) => {
        if (signal.aborted) return;
        setItems(data);
      });
    return () => controller.abort();
  }, [items]);

  async function submit() {
    setSending(true);
    setMessage("");
    try {
      const item = await api.app.feedback.create({
        title: title.trim(),
        content: content.trim(),
        snapshots: [],
      });
      setTitle("");
      setContent("");
      setMessage(t("Feedback sent. Thank you!", "已收到你的反馈，谢谢！"));
      if (item && items) setItems([item, ...items]);
      else setItems(undefined);
    } catch {
      setMessage(
        t("Could not send feedback. Try again.", "反馈发送失败，请重试。")
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <Page>
      <Card>
        <Field
          label={t("Subject", "标题")}
          value={title}
          maxLength={200}
          editable={!sending}
          onChangeText={(value) => {
            setTitle(value);
            setMessage("");
          }}
        />
        <Field
          label={t("Details", "详细描述")}
          value={content}
          multiline
          maxLength={2000}
          editable={!sending}
          onChangeText={(value) => {
            setContent(value);
            setMessage("");
          }}
        />
        <Button
          label={
            sending ? t("Sending…", "发送中…") : t("Send feedback", "发送反馈")
          }
          disabled={
            sending || !title.trim() || !content.trim() || items === undefined
          }
          onPress={submit}
        />
        {message ? (
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: theme.inkMuted }}
          >
            {message}
          </Text>
        ) : null}
      </Card>
      <Text
        accessibilityRole="header"
        style={{ color: theme.ink, fontSize: 18, fontWeight: "600" }}
      >
        {t("My feedback", "我的反馈")}
      </Text>
      {items === undefined ? (
        <ActivityIndicator color={theme.inkMuted} />
      ) : items === null ? (
        <Card>
          <Text style={{ color: theme.ink }}>
            {t("Could not load feedback.", "反馈加载失败。")}
          </Text>
          <Button
            label={t("Retry", "重试")}
            variant="secondary"
            disabled={sending}
            onPress={() => setItems(undefined)}
          />
        </Card>
      ) : items.length === 0 ? (
        <Text style={{ color: theme.inkMuted }}>
          {t("No feedback yet.", "暂无反馈。")}
        </Text>
      ) : (
        items.map((item) => (
          <Card key={item.id}>
            <Text style={{ color: theme.inkMuted }}>
              {new Date(item.createdAt).toLocaleDateString(t("en", "zh-CN"))} ·{" "}
              {item.status === "REPLIED"
                ? t("Replied", "已回复")
                : t("Pending", "待回复")}
            </Text>
            <Text style={{ color: theme.ink, fontWeight: "600", fontSize: 16 }}>
              {item.title}
            </Text>
            {item.content ? (
              <Text selectable style={{ color: theme.ink, lineHeight: 21 }}>
                {item.content}
              </Text>
            ) : null}
            {item.replyContent ? (
              <View
                style={{
                  borderLeftWidth: 2,
                  borderColor: theme.accent,
                  paddingLeft: 12,
                  gap: 4,
                }}
              >
                <Text style={{ color: theme.inkMuted }}>
                  {t("Reply", "回复")}
                </Text>
                <Text selectable style={{ color: theme.ink, lineHeight: 21 }}>
                  {item.replyContent}
                </Text>
              </View>
            ) : null}
          </Card>
        ))
      )}
    </Page>
  );
}
