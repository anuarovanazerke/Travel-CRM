import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import en from "../locales/en.json";
import ru from "../locales/ru.json";
import kk from "../locales/kk.json";

export const LANGUAGE_KEY = "travelcrm-language";
export const localeByLanguage = { en: "en-GB", ru: "ru-RU", kk: "kk-KZ" } as const;
export type Language = keyof typeof localeByLanguage;
const supported = Object.keys(localeByLanguage);
const savedLanguage = typeof localStorage === "undefined" ? null : localStorage.getItem(LANGUAGE_KEY);

if (typeof document !== "undefined") {
  const language = supported.includes(savedLanguage ?? "") ? savedLanguage! : "ru";
  document.documentElement.lang = language;
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ru: { translation: ru }, kk: { translation: kk } },
  lng: supported.includes(savedLanguage ?? "") ? savedLanguage! : "ru",
  fallbackLng: "en",
  supportedLngs: supported,
  interpolation: { escapeValue: false },
  returnNull: false,
  missingKeyHandler: (languages, _namespace, key) => {
    if (import.meta.env.DEV) console.warn(`[i18n] Missing translation key "${key}" for ${languages.join(", ")}`);
  },
});

export function useText() {
  const { t, i18n: instance } = useTranslation();
  return (key: string, options?: Record<string, unknown>): string => {
    const current = instance.language.split("-")[0];
    if (current !== "en" && instance.getResource(current, "translation", key) === undefined) {
      if (import.meta.env.DEV) console.warn(`[i18n] Missing translation key "${key}" for ${current}; using English.`);
      return String(instance.t(key, { ...options, lng: "en" }));
    }
    return String(t(key, options as never));
  };
}

export function localeFor(language: string | undefined) {
  return localeByLanguage[(language?.split("-")[0] ?? "ru") as Language] ?? localeByLanguage.ru;
}

export { i18n };
