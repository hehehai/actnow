import type { PropsWithChildren } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/lib/theme";

export function Page({ children }: PropsWithChildren) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{
        padding: 20,
        paddingBottom: insets.bottom + 28,
        gap: 16,
        width: "100%",
        maxWidth: 640,
        alignSelf: "center",
      }}
    >
      {children}
    </ScrollView>
  );
}
export function Card({ children }: PropsWithChildren) {
  const theme = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.surface,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: theme.border,
        padding: 18,
        gap: 14,
      }}
    >
      {children}
    </View>
  );
}
export function Button({
  label,
  onPress,
  disabled,
  variant = "primary",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger";
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({
        opacity: disabled ? 0.46 : pressed ? 0.74 : 1,
        minHeight: 50,
        borderRadius: 16,
        paddingHorizontal: 15,
        paddingVertical: 12,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor:
          variant === "primary"
            ? theme.ink
            : variant === "danger"
              ? theme.dangerSoft
              : theme.surfaceMuted,
      })}
    >
      <Text
        style={{
          fontSize: 16,
          fontWeight: "600",
          color:
            variant === "primary"
              ? theme.inkInverse
              : variant === "danger"
                ? theme.danger
                : theme.ink,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function Field({
  label,
  style,
  ...props
}: TextInputProps & { label: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontSize: 14, fontWeight: "600", color: theme.inkMuted }}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.inkSubtle}
        selectionColor={theme.accent}
        style={[
          {
            minHeight: props.multiline ? 104 : 50,
            color: theme.ink,
            backgroundColor: theme.surfaceMuted,
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 13,
            fontSize: 16,
            textAlignVertical: props.multiline ? "top" : "center",
          },
          style,
        ]}
        {...props}
      />
    </View>
  );
}
