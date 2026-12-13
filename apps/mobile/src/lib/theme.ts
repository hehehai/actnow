import { createContext, useContext } from "react";
import { Platform, useColorScheme } from "react-native";

export type AppearanceMode = "system" | "light" | "dark";

export const ThemePreferenceContext = createContext<AppearanceMode>("system");

export const FONT_SERIF = Platform.select({
  ios: "Georgia",
  android: "serif",
  default: "Georgia, serif",
});

export const TABULAR_NUMS: "tabular-nums"[] = ["tabular-nums"];

export const RADII = {
  card: 28,
  xl: 24,
  sheet: 32,
  badge: 14,
  md: 16,
  control: 18,
  pill: 999,
} as const;

export interface ThemePalette {
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceHero: string;
  surfaceMuted: string;
  surfaceWarm: string;
  surfaceWarmBorder: string;
  border: string;
  borderStrong: string;
  ink: string;
  inkInverse: string;
  inkMuted: string;
  inkSubtle: string;
  pillActiveBg: string;
  accent: string;
  accentAmber: string;
  accentText: string;
  accentSoft: string;
  accentBorder: string;
  success: string;
  successSoft: string;
  successBorder: string;
  warning: string;
  warningSoft: string;
  warningBorder: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  paywallBg: string;
  paywallCard: string;
  paywallSecondary: string;
  paywallBorder: string;
  paywallInk: string;
  paywallInkMuted: string;
  shadow: string;
}

export const LIGHT_THEME: ThemePalette = {
  isDark: false,
  bg: "#F7F6F2",
  surface: "#FFFFFF",
  surfaceHero: "#EFECE5",
  surfaceMuted: "#F1EFE9",
  surfaceWarm: "#FFF4E5",
  surfaceWarmBorder: "#FDE68A",
  border: "#ECEAE4",
  borderStrong: "#DDD9CF",
  ink: "#1C1C1E",
  inkInverse: "#FFFFFF",
  inkMuted: "#63615C",
  inkSubtle: "#94918A",
  pillActiveBg: "#F1EFE9",
  accent: "#F97316",
  accentAmber: "#F59E0B",
  accentText: "#FFFFFF",
  accentSoft: "#FFF4E5",
  accentBorder: "#FDE68A",
  success: "#16A34A",
  successSoft: "#EDF9F0",
  successBorder: "#C6F0D1",
  warning: "#D97706",
  warningSoft: "#FFF4E5",
  warningBorder: "#FDE68A",
  danger: "#DC2626",
  dangerSoft: "#FEF2F2",
  dangerBorder: "#FECACA",
  paywallBg: "#1C1C1B",
  paywallCard: "#262624",
  paywallSecondary: "#333331",
  paywallBorder: "#3A3A38",
  paywallInk: "#FFFFFF",
  paywallInkMuted: "#A8A6A1",
  shadow: "rgba(28, 28, 30, 0.06)",
};

export const DARK_THEME: ThemePalette = {
  isDark: true,
  bg: "#121211",
  surface: "#1C1C1B",
  surfaceHero: "#232220",
  surfaceMuted: "#262624",
  surfaceWarm: "#2B2114",
  surfaceWarmBorder: "#6B4A1B",
  border: "#2E2E2B",
  borderStrong: "#3F3F3B",
  ink: "#F7F6F2",
  inkInverse: "#1C1C1E",
  inkMuted: "#A8A6A1",
  inkSubtle: "#7A7873",
  pillActiveBg: "#2E2E2C",
  accent: "#F97316",
  accentAmber: "#F59E0B",
  accentText: "#FFFFFF",
  accentSoft: "#2C1D10",
  accentBorder: "#7C3E12",
  success: "#22C55E",
  successSoft: "#112618",
  successBorder: "#1D4D2E",
  warning: "#F59E0B",
  warningSoft: "#2B2112",
  warningBorder: "#7A5416",
  danger: "#EF4444",
  dangerSoft: "#2D1416",
  dangerBorder: "#7F1D1D",
  paywallBg: "#1C1C1B",
  paywallCard: "#262624",
  paywallSecondary: "#333331",
  paywallBorder: "#3A3A38",
  paywallInk: "#FFFFFF",
  paywallInkMuted: "#A8A6A1",
  shadow: "rgba(0, 0, 0, 0.4)",
};

export function useTheme(): ThemePalette {
  const scheme = useColorScheme();
  const mode = useContext(ThemePreferenceContext);
  const resolvedDark = mode === "system" ? scheme === "dark" : mode === "dark";
  return resolvedDark ? DARK_THEME : LIGHT_THEME;
}
