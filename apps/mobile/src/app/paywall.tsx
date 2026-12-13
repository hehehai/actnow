import { SUBSCRIPTION_PLAN_FEATURES } from "@actnow/common/subscription";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button, Page } from "@/components/ui";
import { usePreferences } from "@/lib/preferences";
import {
  openPurchases,
  purchaseError,
  waitForEntitlement,
} from "@/lib/purchases";
import { useSession } from "@/lib/session";
import { FONT_SERIF, useTheme } from "@/lib/theme";

type Action = "purchase" | "restore" | "check";

export default function Paywall() {
  const { user } = useSession();
  // A new account must not inherit selected packages or checkout feedback.
  return <Plans key={user?.id} />;
}

function Plans() {
  const { user, entitlement, refreshEntitlement } = useSession();
  const { t } = usePreferences();
  const theme = useTheme();
  const router = useRouter();
  const [store, setStore] =
    useState<Awaited<ReturnType<typeof openPurchases>>>();
  const offers = typeof store === "object" ? store.offers : undefined;
  const [selection, setSelection] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState<Action | null>(null);
  const mounted = useRef(false);
  const locked = useRef(false);
  const userId = user?.id;
  const active = !!entitlement && entitlement.plan !== "FREE";
  const selected = offers?.find((item) => item.id === selection) ?? offers?.[0];
  const features = active
    ? entitlement.features
    : SUBSCRIPTION_PLAN_FEATURES[selected?.plan ?? "PRO"];

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!userId || active || store) return;
    let ignore = false;
    void openPurchases(userId).then((result) => {
      if (!ignore) setStore(result);
    });
    return () => {
      ignore = true;
    };
  }, [userId, active, store]);

  async function run(action: Action) {
    if (locked.current) return;
    locked.current = true;
    setBusy(action);
    setMessage("");
    try {
      const latest = await refreshEntitlement().catch(() => null);
      if (!mounted.current) return;
      if (!latest) {
        setMessage(
          t(
            "Could not check your plan. Try again.",
            "无法确认当前方案，请重试。"
          )
        );
        return;
      }
      if (latest.plan !== "FREE" || action === "check") return;
      if (!store || typeof store === "string") return;
      if (action === "restore") {
        if (!(await store.restore())) {
          if (!mounted.current) return;
          const restored = await refreshEntitlement();
          if (restored && restored.plan !== "FREE") return;
          setMessage(
            t("No active store subscription found.", "未找到有效的商店订阅。")
          );
          return;
        }
      } else {
        if (!selected) return;
        await selected.purchase();
      }
      if (!mounted.current) return;
      setPending(true);
      const confirmed = await waitForEntitlement(
        refreshEntitlement,
        () => mounted.current
      );
      if (confirmed) setPending(false);
    } catch (error) {
      const reason = purchaseError(error);
      if (reason === "pending") setPending(true);
      if (reason === "otherAccount")
        setMessage(
          t(
            "Sign in with the account used for the original purchase.",
            "请使用最初购买订阅的账号登录。"
          )
        );
      if (reason === "failed")
        setMessage(
          action === "restore"
            ? t(
                "Could not restore purchases. Try again.",
                "恢复购买失败，请重试。"
              )
            : t(
                "Could not complete the purchase. Check your store account.",
                "未能完成购买，请检查商店账号。"
              )
        );
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }

  const cycle = {
    weekly: t("Weekly", "每周"),
    monthly: t("Monthly", "每月"),
    yearly: t("Yearly", "每年"),
  };
  const muted = [styles.body, { color: theme.inkMuted }];
  const unavailable =
    typeof store === "string"
      ? {
          expoGo: t(
            "Expo Go doesn’t support purchases. Use a native development or release build.",
            "Expo Go 不支持购买，请使用原生开发版或正式版。"
          ),
          native: t(
            "This build does not include native store billing.",
            "此版本未集成原生商店支付。"
          ),
          key: t(
            "This build needs a valid RevenueCat key for this store.",
            "此版本未配置对应商店的有效 RevenueCat 密钥。"
          ),
        }[store]
      : null;
  const links = [
    [t("Terms", "服务条款"), process.env.EXPO_PUBLIC_TERMS_URL],
    [t("Privacy", "隐私政策"), process.env.EXPO_PUBLIC_PRIVACY_URL],
  ] as const;

  return (
    <Page>
      <View style={[styles.hero, { backgroundColor: theme.paywallBg }]}>
        <View style={styles.row}>
          <Ionicons name="sparkles" size={16} color={theme.accentAmber} />
          <Text style={[styles.eyebrow, { color: theme.accentAmber }]}>
            {active ? t("CURRENT PLAN", "当前方案") : "ACTNOW"}
          </Text>
        </View>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: theme.paywallInk }]}
        >
          {active
            ? `Actnow ${features.label}`
            : t("More room for ideas", "为灵感留出更多空间")}
        </Text>
        <Text style={[styles.body, { color: theme.paywallInkMuted }]}>
          {t(
            `${features.label} · Up to ${features.maxPosts.toLocaleString()} posts, including private posts.`,
            `${features.label} · 最多 ${features.maxPosts.toLocaleString()} 篇，支持私密发布。`
          )}
        </Text>
      </View>

      {!user ? (
        <Button
          label={t("Sign in to see plans", "登录查看方案")}
          onPress={() => router.push("/sign-in")}
        />
      ) : active ? (
        <Text accessibilityLiveRegion="polite" style={muted}>
          {t(
            `Your ${features.label} plan is active on ${user.email}.`,
            `${user.email} 已开通 ${features.label}。`
          )}
        </Text>
      ) : unavailable ? (
        <Text style={muted}>{unavailable}</Text>
      ) : pending ? (
        <Text accessibilityLiveRegion="polite" style={muted}>
          {t(
            "Waiting for confirmation. Check your plan again later instead of purchasing twice.",
            "正在等待确认，请稍后刷新方案，不要重复购买。"
          )}
        </Text>
      ) : !offers ? (
        <ActivityIndicator color={theme.accent} />
      ) : !selected ? (
        <>
          <Text style={muted}>
            {t(
              "No plans available from the store right now.",
              "商店暂时没有可用的订阅方案。"
            )}
          </Text>
          <Button
            variant="secondary"
            label={t("Reload plans", "重新加载方案")}
            onPress={() => setStore(undefined)}
            disabled={!!busy}
          />
        </>
      ) : (
        <>
          <Text style={muted}>
            {t(`Choose a plan for ${user.email}`, `为 ${user.email} 选择方案`)}
          </Text>
          <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
            {offers.map((offer) => {
              const checked = offer === selected;
              return (
                <Pressable
                  key={offer.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked, disabled: !!busy }}
                  disabled={!!busy}
                  onPress={() => setSelection(offer.id)}
                  style={({ pressed }) => [
                    styles.plan,
                    {
                      backgroundColor: checked
                        ? theme.accentSoft
                        : theme.surface,
                      borderColor: checked ? theme.accent : theme.borderStrong,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={checked ? "radio-button-on" : "radio-button-off"}
                    size={22}
                    color={checked ? theme.accent : theme.inkSubtle}
                  />
                  <Text style={[styles.label, { color: theme.ink, flex: 1 }]}>
                    {SUBSCRIPTION_PLAN_FEATURES[offer.plan].label} ·{" "}
                    {cycle[offer.cycle]}
                  </Text>
                  <Text
                    style={[styles.label, { color: theme.ink, flexShrink: 1 }]}
                  >
                    {offer.price}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {entitlement ? (
            <Button
              label={
                busy === "purchase"
                  ? t("Purchasing…", "购买中…")
                  : t(
                      `Subscribe to ${features.label}`,
                      `订阅 ${features.label}`
                    )
              }
              onPress={() => void run("purchase")}
              disabled={!!busy}
            />
          ) : null}
          <Text style={[styles.caption, { color: theme.inkMuted }]}>
            {Platform.OS === "ios"
              ? t(
                  "Renews automatically until canceled. Manage subscriptions in your App Store account.",
                  "订阅会自动续费，可在 App Store 账号中管理或取消。"
                )
              : t(
                  "Renews automatically until canceled. Manage subscriptions in Google Play.",
                  "订阅会自动续费，可在 Google Play 中管理或取消。"
                )}
          </Text>
        </>
      )}
      {user && (active || !entitlement || pending) ? (
        <Button
          variant="secondary"
          disabled={!!busy}
          label={
            busy ? t("Checking…", "确认中…") : t("Check my plan", "刷新方案")
          }
          onPress={() => void run("check")}
        />
      ) : null}
      {message ? (
        <Text accessibilityLiveRegion="polite" style={muted}>
          {message}
        </Text>
      ) : null}
      <View style={styles.footer}>
        {user && !active && store && !unavailable ? (
          <Pressable
            accessibilityRole="button"
            disabled={!!busy}
            onPress={() => void run("restore")}
            style={styles.link}
          >
            <Text style={{ color: theme.ink }}>
              {busy === "restore"
                ? t("Restoring…", "恢复中…")
                : t("Restore purchases", "恢复购买")}
            </Text>
          </Pressable>
        ) : null}
        {links.map(([label, url]) =>
          url?.startsWith("https://") ? (
            <Pressable
              key={label}
              accessibilityRole="link"
              style={styles.link}
              onPress={() =>
                void Linking.openURL(url).catch(() =>
                  setMessage(t("Unable to open link.", "无法打开链接。"))
                )
              }
            >
              <Text style={{ color: theme.inkMuted }}>{label}</Text>
            </Pressable>
          ) : null
        )}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 12, borderRadius: 26, padding: 22 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  eyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 1.4 },
  title: {
    fontSize: 31,
    fontFamily: FONT_SERIF,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  body: { fontSize: 15, lineHeight: 22 },
  caption: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  plan: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 18,
    borderWidth: 1.5,
    borderRadius: 18,
  },
  label: { fontSize: 16, fontWeight: "600", fontVariant: ["tabular-nums"] },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 18,
    justifyContent: "center",
  },
  link: { minHeight: 44, justifyContent: "center" },
});
