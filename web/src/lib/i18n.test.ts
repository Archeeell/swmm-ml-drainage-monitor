import i18next from "i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/locales/en.json";
import id from "@/locales/id.json";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  initI18n,
  normalizeLanguage,
} from "@/lib/i18n";

function collectLeafKeys(
  obj: Record<string, unknown>,
  prefix = "",
): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      keys.push(...collectLeafKeys(value as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe("i18n configuration and locale parity", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = "";
  });

  it("keeps identical translation keys in id.json and en.json", () => {
    expect(collectLeafKeys(id)).toEqual(collectLeafKeys(en));
  });

  it("normalizes supported and unsupported language tags", () => {
    expect(normalizeLanguage("en")).toBe("en");
    expect(normalizeLanguage("en-US")).toBe("en");
    expect(normalizeLanguage("EN_gb")).toBe("en");
    expect(normalizeLanguage("id")).toBe("id");
    expect(normalizeLanguage("id-ID")).toBe("id");
    expect(normalizeLanguage("fr-FR")).toBe(DEFAULT_LANGUAGE);
    expect(normalizeLanguage("")).toBe(DEFAULT_LANGUAGE);
    expect(normalizeLanguage(null)).toBe(DEFAULT_LANGUAGE);
  });

  it("falls back to Indonesian when browser language is unsupported", () => {
    vi.spyOn(window.navigator, "language", "get").mockReturnValue("ja-JP");
    vi.spyOn(window.navigator, "languages", "get").mockReturnValue(["ja-JP"]);

    const instance = initI18n(i18next.createInstance());
    expect(instance.resolvedLanguage).toBe("id");
    expect(document.documentElement.lang).toBe("id");
    expect(document.title).toBe("Pemantau Luapan Drainase");

    vi.restoreAllMocks();
  });

  it("detects English from browser language when no preference is stored", () => {
    vi.spyOn(window.navigator, "language", "get").mockReturnValue("en-US");
    vi.spyOn(window.navigator, "languages", "get").mockReturnValue(["en-US"]);

    const instance = initI18n(i18next.createInstance());
    expect(instance.resolvedLanguage).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.title).toBe("Drainage Overflow Monitor");

    vi.restoreAllMocks();
  });

  it("persists language changes to localStorage and updates document lang", async () => {
    const instance = initI18n(i18next.createInstance());
    await instance.changeLanguage("en");
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.title).toBe("Drainage Overflow Monitor");

    await instance.changeLanguage("id");
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("id");
    expect(document.documentElement.lang).toBe("id");
    expect(document.title).toBe("Pemantau Luapan Drainase");
  });
});
