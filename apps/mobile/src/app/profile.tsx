import { useEffect, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { Button, Card, Field, Page } from "@/components/ui";
import { api } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

type Profile = Pick<
  NonNullable<Awaited<ReturnType<typeof api.app.user.getProfile>>>,
  "name" | "email" | "bio"
>;

export default function ProfileScreen() {
  const { t } = usePreferences();
  const { refreshSession } = useSession();
  const theme = useTheme();
  const [profile, setProfile] = useState<Profile | null>();
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (profile !== undefined) return;
    const controller = new AbortController();
    const { signal } = controller;
    void api.app.user
      .getProfile(undefined, { signal })
      .catch(() => null)
      .then((data) => {
        if (signal.aborted) return;
        setProfile(data);
        setName(data?.name ?? "");
        setBio(data?.bio ?? "");
      });
    return () => controller.abort();
  }, [profile]);

  const nameChanged = name.trim() !== profile?.name;
  const bioChanged = bio.trim() !== (profile?.bio ?? "");

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const updated = await api.app.user.updateProfile({
        name: nameChanged ? name.trim() : undefined,
        bio: bioChanged ? bio.trim() : undefined,
      });
      if (!updated) throw new Error();
      setProfile(updated);
      setName(updated.name);
      setBio(updated.bio ?? "");
      setMessage(t("Profile saved.", "资料已保存。"));
      await refreshSession().catch(() =>
        setMessage(
          t("Saved. Account refresh failed.", "已保存，账号信息刷新失败。")
        )
      );
    } catch {
      setMessage(
        t("Could not save your profile. Try again.", "资料保存失败，请重试。")
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page>
      {profile === undefined ? (
        <ActivityIndicator color={theme.inkMuted} />
      ) : profile === null ? (
        <Card>
          <Text style={{ color: theme.ink }}>
            {t("Could not load your profile.", "资料加载失败。")}
          </Text>
          <Button
            label={t("Retry", "重试")}
            onPress={() => setProfile(undefined)}
            variant="secondary"
          />
        </Card>
      ) : (
        <Card>
          <Text selectable style={{ color: theme.inkMuted }}>
            {profile.email}
          </Text>
          <Field
            label={t("Display name", "昵称")}
            value={name}
            editable={!saving}
            onChangeText={(value) => {
              setName(value);
              setMessage("");
            }}
          />
          <Field
            label={t("Bio", "个人简介")}
            multiline
            maxLength={500}
            value={bio}
            editable={!saving}
            onChangeText={(value) => {
              setBio(value);
              setMessage("");
            }}
          />
          <Button
            label={
              saving ? t("Saving…", "保存中…") : t("Save changes", "保存更改")
            }
            disabled={saving || !name.trim() || !(nameChanged || bioChanged)}
            onPress={save}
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
      )}
    </Page>
  );
}
