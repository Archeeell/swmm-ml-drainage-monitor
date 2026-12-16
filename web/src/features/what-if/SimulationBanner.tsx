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

  const formattedRainfall = formatNumber(rainfallIntensity, i18n.language, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });

  return (
    <div
      className="flex items-center justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm"
      role="status"
      aria-live="polite"
    >
      <div className="flex-1 space-y-0.5">
        <div className="font-medium text-primary">{t("whatif.simulationBanner")}</div>
        <div className="text-muted-foreground">
          {t("whatif.simulationBannerHint", {
            rainfall: `${formattedRainfall} ${t("units.rainfall")}`,
          })}
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={onReset}
        className="shrink-0"
        aria-label={t("whatif.resetHint")}
      >
        <X className="h-4 w-4 mr-1" aria-hidden="true" />
        {t("whatif.resetButton")}
      </Button>
    </div>
  );
}
