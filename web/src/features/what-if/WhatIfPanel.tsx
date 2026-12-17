import { useEffect } from "react";
import { CircleAlert, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { RAINFALL_RANGE } from "@/data/schemas";
import { WhatIfSlider } from "./WhatIfSlider";
import { cn } from "@/lib/utils";
import type { UseWhatIfResult } from "./useWhatIf";

export interface WhatIfPanelProps {
  whatIf: UseWhatIfResult;
  isApiWaking?: boolean;
  defaultRainfall?: number;
  onSimulationStart?: () => void;
  className?: string;
}

const FALLBACK_RAINFALL = 50;

function clampRainfall(value: number): number {
  return Math.max(RAINFALL_RANGE.min, Math.min(RAINFALL_RANGE.max, value));
}

/**
 * What-if simulation panel integrated into PointDetail.
 *
 * Moving the slider enters simulation mode if inactive; while waking, the last
 * successful prediction stays visible and the slider remains interactive.
 */
export function WhatIfPanel({
  whatIf,
  isApiWaking = false,
  defaultRainfall = FALLBACK_RAINFALL,
  onSimulationStart,
  className,
}: WhatIfPanelProps) {
  const { t } = useTranslation();
  const {
    isActive,
    rainfallIntensity,
    isLoading,
    error,
    predictions,
    updateRainfall,
    startSimulation,
    retry,
  } = whatIf;

  useEffect(() => {
    if (!isActive && onSimulationStart) {
      startSimulation(clampRainfall(defaultRainfall));
      onSimulationStart();
    }
  }, [isActive, startSimulation, onSimulationStart, defaultRainfall]);

  const sliderValue = clampRainfall(rainfallIntensity ?? defaultRainfall);
  const outOfRange = isActive && (predictions?.out_of_range ?? false);
  const showWaking = isLoading && isApiWaking;

  const handleSliderChange = (nextValue: number) => {
    if (isActive) {
      updateRainfall(nextValue);
    } else {
      startSimulation(nextValue);
    }
  };

  return (
    <div className={cn("space-y-3 rounded-lg border bg-card p-4", className)}>
      <div>
        <h3 className="text-sm font-semibold">{t("whatif.title")}</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t("whatif.subtitle")}
        </p>
      </div>

      <WhatIfSlider
        value={sliderValue}
        onChange={handleSliderChange}
        isLoading={isLoading}
        isWaking={showWaking}
        outOfRange={outOfRange}
      />

      {error && !isLoading && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-status-flood-border bg-status-flood-soft px-3 py-2 text-xs text-status-flood"
        >
          <span className="flex min-w-0 items-center gap-1.5 font-medium">
            <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{t("whatif.error")}</span>
          </span>
          <Button
            type="button"
            variant="danger"
            size="sm"
            onClick={retry}
            className="h-7 px-2.5 text-xs"
          >
            <RefreshCw aria-hidden="true" className="size-3" />
            {t("server.tryAgain")}
          </Button>
        </div>
      )}
    </div>
  );
}
