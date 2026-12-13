export const PRIMARY_LANGUAGES = [
  { code: "en", badge: "EN", label: "English", zhLabel: "英语", flag: "🇺🇸" },
  {
    code: "pt",
    badge: "PT",
    label: "Português (BR)",
    zhLabel: "葡萄牙语",
    flag: "🇧🇷",
  },
  { code: "ja", badge: "JA", label: "日本語", zhLabel: "日语", flag: "🇯🇵" },
  { code: "ko", badge: "KO", label: "한국어", zhLabel: "韩语", flag: "🇰🇷" },
  {
    code: "es",
    badge: "ES",
    label: "Español",
    zhLabel: "西班牙语",
    flag: "🇪🇸",
  },
  { code: "zh", badge: "ZH", label: "简体中文", zhLabel: "中文", flag: "🇨🇳" },
] as const;

export type PrimaryLanguageCode = (typeof PRIMARY_LANGUAGES)[number]["code"];

export const DEFAULT_PRIMARY_LANGUAGE: PrimaryLanguageCode = "en";

export const PRIMARY_LANGUAGE_CODES = PRIMARY_LANGUAGES.map(
  (language) => language.code
) as [PrimaryLanguageCode, ...PrimaryLanguageCode[]];

const PRIMARY_LANGUAGE_SET = new Set<string>(PRIMARY_LANGUAGE_CODES);

/**
 * Normalizes locale/language tags such as `pt-BR`, `zh-CN`, `ja_JP`, `EN`
 * into one of Actnow's 6 supported primary languages (`en`, `pt`, `ja`, `ko`, `es`, `zh`).
 */
export function normalizePrimaryLanguage(
  value: unknown
): PrimaryLanguageCode | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return undefined;

  const primary = trimmed.split(/[-_]/u)[0];
  if (!primary) return undefined;
  return PRIMARY_LANGUAGE_SET.has(primary)
    ? (primary as PrimaryLanguageCode)
    : undefined;
}

export const normalizeUserLocale = normalizePrimaryLanguage;

export function getPrimaryLanguageMeta(code?: string | null) {
  const normalized = normalizePrimaryLanguage(code);
  return (
    PRIMARY_LANGUAGES.find((language) => language.code === normalized) ?? null
  );
}

export function getPrimaryLanguageBadge(code?: string | null): string {
  const meta = getPrimaryLanguageMeta(code);
  if (meta) return meta.badge;
  const trimmed = code?.trim().toUpperCase();
  return trimmed || "EN";
}

export function getPrimaryLanguageLabel(code?: string | null): string {
  const meta = getPrimaryLanguageMeta(code);
  if (meta) return meta.label;
  return code?.trim() || "English";
}

export function getPrimaryLanguageZhLabel(code?: string | null): string {
  const meta = getPrimaryLanguageMeta(code);
  if (meta) return meta.zhLabel;
  return code?.trim() || "英语";
}

export function getPrimaryLanguageFlag(code?: string | null): string {
  const meta = getPrimaryLanguageMeta(code);
  return meta?.flag ?? "🌐";
}

/**
 * Validates and normalizes an ISO 3166-1 alpha-2 country code.
 * Filters out Cloudflare sentinel codes like `XX` (unknown) and `T1` (Tor).
 */
export function normalizeCountryCode(value?: string | null): string | null {
  const code = value?.trim().toUpperCase();
  if (!code || !/^[A-Z]{2}$/.test(code)) return null;
  if (code === "XX" || code === "ZZ") return null;
  return code;
}

/**
 * Converts a valid 2-letter ISO country code (e.g. `JP`, `BR`, `US`)
 * to its regional indicator flag emoji (`🇯🇵`, `🇧🇷`, `🇺🇸`).
 */
export function countryCodeToFlagEmoji(value?: string | null): string {
  const code = normalizeCountryCode(value);
  if (!code) return "";
  const first = 0x1f1e6 + (code.charCodeAt(0) - 65);
  const second = 0x1f1e6 + (code.charCodeAt(1) - 65);
  return String.fromCodePoint(first, second);
}

const displayNamesCache = new Map<string, Intl.DisplayNames | null>();

function getRegionDisplayNames(locale: string): Intl.DisplayNames | null {
  if (displayNamesCache.has(locale)) {
    return displayNamesCache.get(locale) ?? null;
  }
  try {
    const formatter = new Intl.DisplayNames([locale], { type: "region" });
    displayNamesCache.set(locale, formatter);
    return formatter;
  } catch {
    displayNamesCache.set(locale, null);
    return null;
  }
}

export function getCountryDisplayName(
  value?: string | null,
  locale = "en"
): string | null {
  const code = normalizeCountryCode(value);
  if (!code) return null;
  const formatter = getRegionDisplayNames(locale);
  try {
    return formatter?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function formatLocationSummary(
  input?: {
    countryCode?: string | null;
    city?: string | null;
    region?: string | null;
  } | null,
  locale = "en"
): string {
  if (!input) return "";
  const countryName = getCountryDisplayName(input.countryCode, locale);
  const city = input.city?.trim() || "";
  const region = input.region?.trim() || "";

  const parts: string[] = [];
  if (countryName) parts.push(countryName);
  if (city) {
    parts.push(city);
  } else if (region && region !== countryName) {
    parts.push(region);
  }
  return parts.join(" · ");
}
