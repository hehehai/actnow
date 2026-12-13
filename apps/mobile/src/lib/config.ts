export function resolveApiOrigin(
  value: string | undefined,
  platform: string,
  development: boolean
) {
  const local =
    platform === "android" ? "http://10.0.2.2:3002" : "http://localhost:3002";
  const configured = value?.trim() || (development ? local : "");
  if (!configured)
    throw new Error("Set EXPO_PUBLIC_API_URL before building a release.");
  const url = new URL(configured);
  if (
    (url.protocol !== "https:" && !(development && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "EXPO_PUBLIC_API_URL must be an HTTPS origin (development also allows HTTP)."
    );
  }
  return url.origin;
}

export type Language = "en" | "zh";
export type LanguageMode = Language | "system";
export function deviceLanguage(
  locales: readonly { languageCode: string | null }[]
): Language {
  for (const { languageCode } of locales) {
    if (languageCode === "zh" || languageCode === "en") return languageCode;
  }
  return "en";
}
