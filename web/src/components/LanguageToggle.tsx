import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  SUPPORTED_LANGUAGES,
  normalizeLanguage,
  type AppLanguage,
} from "@/lib/i18n";

export function LanguageToggle() {
  const { i18n, t } = useTranslation();
  const activeLanguage = normalizeLanguage(
    i18n.resolvedLanguage ?? i18n.language,
  );

  const handleSelect = (lang: AppLanguage) => {
    if (lang !== activeLanguage) {
      void i18n.changeLanguage(lang);
    }
  };

  return (
    <div
      role="group"
      aria-label={t("language.label")}
      className="inline-flex items-center rounded-md border border-border bg-card p-0.5"
    >
      {SUPPORTED_LANGUAGES.map((lang) => {
        const isActive = activeLanguage === lang;
        const ariaLabel =
          lang === "id" ? t("language.switchToId") : t("language.switchToEn");

        return (
          <Button
            key={lang}
            type="button"
            size="sm"
            variant={isActive ? "default" : "ghost"}
            aria-pressed={isActive}
            aria-label={ariaLabel}
            onClick={() => {
              handleSelect(lang);
            }}
            className="h-7 min-w-9 px-2.5 text-xs font-medium"
          >
            {t(`language.${lang}`)}
          </Button>
        );
      })}
    </div>
  );
}
