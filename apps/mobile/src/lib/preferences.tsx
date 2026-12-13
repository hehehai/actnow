import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocales } from "expo-localization";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from "react";
import { deviceLanguage, type LanguageMode, type Language } from "./config";
import { type AppearanceMode, ThemePreferenceContext } from "./theme";

interface Preferences {
  appearance: AppearanceMode;
  languageMode: LanguageMode;
  language: Language;
  setAppearance: (value: AppearanceMode) => void;
  setLanguage: (value: LanguageMode) => void;
  t: (en: string, zh: string) => string;
}
const Context = createContext<Preferences | null>(null);
export function usePreferences() {
  const preferences = useContext(Context);
  if (!preferences) throw new Error("Missing PreferencesProvider");
  return preferences;
}
const storageKey = "actnow.preferences.v1";
export function PreferencesProvider({ children }: PropsWithChildren) {
  const [appearance, setAppearance] = useState<AppearanceMode>("system");
  const [languageMode, setLanguage] = useState<LanguageMode>("system");
  const [ready, setReady] = useState(false);
  const locales = useLocales();
  const language =
    languageMode === "system" ? deviceLanguage(locales) : languageMode;
  useEffect(() => {
    void AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (!raw) return;
        const prefs = JSON.parse(raw);
        if (prefs.appearance === "light" || prefs.appearance === "dark")
          setAppearance(prefs.appearance);
        if (prefs.languageMode === "en" || prefs.languageMode === "zh")
          setLanguage(prefs.languageMode);
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (ready)
      void AsyncStorage.setItem(
        storageKey,
        JSON.stringify({ appearance, languageMode })
      ).catch(() => undefined);
  }, [ready, appearance, languageMode]);
  if (!ready) return null;
  return (
    <Context.Provider
      value={{
        appearance,
        setAppearance,
        language,
        languageMode,
        setLanguage,
        t: (en, zh) => (language === "zh" ? zh : en),
      }}
    >
      <ThemePreferenceContext.Provider value={appearance}>
        {children}
      </ThemePreferenceContext.Provider>
    </Context.Provider>
  );
}
