import i18n, { type i18n as I18nInstance } from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import en from "@/locales/en.json";
import id from "@/locales/id.json";

export const SUPPORTED_LANGUAGES = ["id", "en"] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const DEFAULT_LANGUAGE: AppLanguage = "id";
export const LANGUAGE_STORAGE_KEY = "dom_language";

export const resources = {
  id: { translation: id },
  en: { translation: en },
} as const;

export function normalizeLanguage(language?: string | null): AppLanguage {
  if (!language) {
    return DEFAULT_LANGUAGE;
  }
  const base = language.trim().toLowerCase().split(/[-_]/)[0];
  return base === "en" ? "en" : "id";
}

export function syncDocumentLanguage(language?: string | null): void {
  if (typeof document !== "undefined") {
    const normalized = normalizeLanguage(language);
    document.documentElement.lang = normalized;
    document.title = resources[normalized].translation.app.title;
  }
}

export function initI18n(instance: I18nInstance = i18n): I18nInstance {
  if (instance.isInitialized) {
    syncDocumentLanguage(instance.resolvedLanguage ?? instance.language);
    return instance;
  }

  instance.on("languageChanged", (lng) => {
    syncDocumentLanguage(lng);
  });

  void instance
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      resources,
      fallbackLng: DEFAULT_LANGUAGE,
      supportedLngs: [...SUPPORTED_LANGUAGES],
      nonExplicitSupportedLngs: true,
      load: "languageOnly",
      interpolation: {
        escapeValue: false,
      },
      detection: {
        order: ["localStorage", "navigator"],
        caches: ["localStorage"],
        lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      },
    });

  syncDocumentLanguage(instance.resolvedLanguage ?? instance.language);
  return instance;
}

export const appI18n = initI18n();
