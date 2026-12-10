import { useTranslation } from "react-i18next";
import { LanguageToggle } from "@/components/LanguageToggle";
import { Button } from "@/components/ui/button";
import { formatOverflowRate } from "@/lib/format";
import { formatWitaDateTime } from "@/lib/time";

const SAMPLE_UTC_ISO = "2026-12-10T04:30:00Z";
const SAMPLE_OVERFLOW_RATE = 0.012;

export function App() {
  const { i18n, t } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground sm:p-6">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight">
              {t("app.title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("app.subtitle")}
            </p>
          </div>
          <LanguageToggle />
        </div>

        <dl className="mt-4 space-y-2 rounded-md border border-border bg-background p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted-foreground">
              {t("scaffold.witaPreviewLabel")}
            </dt>
            <dd className="font-medium tabular-nums">
              {formatWitaDateTime(SAMPLE_UTC_ISO, activeLanguage)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted-foreground">
              {t("scaffold.flowPreviewLabel")}
            </dt>
            <dd className="font-medium tabular-nums">
              {formatOverflowRate(SAMPLE_OVERFLOW_RATE, activeLanguage)}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex items-center justify-between gap-2">
          <Button type="button" variant="outline" size="sm" disabled>
            {t("app.version")}
          </Button>
          <span className="text-xs text-muted-foreground">
            {t("status.safe")} / {t("status.warning")} / {t("status.flood")}
          </span>
        </div>
      </div>
    </main>
  );
}
