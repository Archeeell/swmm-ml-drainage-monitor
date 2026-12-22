import { useTranslation } from "react-i18next";
import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

export interface SimulationBannerProps {
  rainfallIntensity: number;
  onReset: () => void;
}

/**
 * Banner shown at the top of the map when what-if simulation is active.
 *
 * Displays the simulated rainfall intensity and a reset button to exit simulation mode.
 */
export function SimulationBanner({ rainfallIntensity, onReset }: SimulationBannerProps) {
  const { t, i18n } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;

  const formattedRainfall = formatNumber(rainfallIntensity, activeLanguage, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });

  return (
    <div
      className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-sim-border bg-sim-soft px-4 py-2 text-sm"
      role="status"
      aria-live="polite"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="font-medium text-sim">{t("whatif.simulationBanner")}</div>
        <div className="text-muted-foreground">
          {t("whatif.simulationBannerHint", {
            rainfall: formattedRainfall,
          })}
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={onReset}
        className="shrink-0"
        title={t("whatif.resetHint")}
      >
        <X className="h-4 w-4 mr-1" aria-hidden="true" />
        {t("whatif.resetButton")}
      </Button>
    </div>
  );
}
