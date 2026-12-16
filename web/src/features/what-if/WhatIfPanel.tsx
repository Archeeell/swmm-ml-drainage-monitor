import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { WhatIfSlider } from "./WhatIfSlider";
import { cn } from "@/lib/utils";
import type { UseWhatIfResult } from "./useWhatIf";

export interface WhatIfPanelProps {
  whatIf: UseWhatIfResult;
  onSimulationStart?: () => void;
  className?: string;
}

/**
 * What-if simulation panel integrated into PointDetail.
 *
 * Shows a rainfall slider and handles simulation state.
 * When first opened (simulation not active), starts simulation at a default value.
 */
export function WhatIfPanel({ whatIf, onSimulationStart, className }: WhatIfPanelProps) {
  const { t } = useTranslation();
  const { isActive, rainfallIntensity, isLoading, predictions, updateRainfall, startSimulation } =
    whatIf;

  // Auto-start simulation with default value (50 mm/h) when panel is first shown
  useEffect(() => {
    if (!isActive && onSimulationStart) {
      const defaultRainfall = 50;
      startSimulation(defaultRainfall);
      onSimulationStart();
    }
  }, [isActive, startSimulation, onSimulationStart]);

  if (!isActive || rainfallIntensity === null) {
    return null;
  }

  const outOfRange = predictions?.out_of_range ?? false;

  return (
    <div className={cn("space-y-3 rounded-lg border bg-card p-4", className)}>
      <div>
        <h3 className="text-sm font-semibold">{t("whatif.title")}</h3>
        <p className="text-xs text-muted-foreground mt-0.5">{t("whatif.subtitle")}</p>
      </div>

      <WhatIfSlider
        value={rainfallIntensity}
        onChange={updateRainfall}
        isLoading={isLoading}
        outOfRange={outOfRange}
      />
    </div>
  );
}
