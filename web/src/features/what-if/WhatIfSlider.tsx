import { useTranslation } from "react-i18next";
import { formatNumber } from "@/lib/format";
import { RAINFALL_RANGE } from "@/data/schemas";
import { AlertCircle, Loader2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";

export interface WhatIfSliderProps {
  value: number;
  onChange: (value: number) => void;
  isLoading?: boolean;
  isWaking?: boolean;
  outOfRange?: boolean;
  disabled?: boolean;
}

/**
 * Rainfall intensity slider for what-if simulation.
 *
 * Bounded to the training range from params.schema.json (dynamically confirmed by GET /meta).
 * Calls onChange with ~300ms debounce (handled by parent useWhatIf hook).
 * Never disables the slider during waking so users can keep adjusting or exit.
 */
export function WhatIfSlider({
  value,
  onChange,
  isLoading = false,
  isWaking = false,
  outOfRange = false,
  disabled = false,
}: WhatIfSliderProps) {
  const { t, i18n } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;

  const handleValueChange = (values: number[]) => {
    const newValue = values[0];
    if (newValue !== undefined) {
      onChange(newValue);
    }
  };

  const formattedValue = formatNumber(value, activeLanguage, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });

  const pendingMessage = isWaking
    ? t("whatif.wakingPending")
    : t("whatif.predicting");

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="rainfall-slider" className="text-sm font-medium">
          {t("whatif.rainfallLabel")}
        </Label>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span className="tabular-nums">
            {t("whatif.currentValue", { value: formattedValue })}
          </span>
          {isLoading && (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>{pendingMessage}</span>
            </span>
          )}
        </div>
      </div>

      <Slider
        id="rainfall-slider"
        value={[value]}
        onValueChange={handleValueChange}
        min={RAINFALL_RANGE.min}
        max={RAINFALL_RANGE.max}
        step={1}
        disabled={disabled}
        className="w-full"
        aria-label={t("whatif.rainfallLabel")}
        aria-valuemin={RAINFALL_RANGE.min}
        aria-valuemax={RAINFALL_RANGE.max}
        aria-valuenow={value}
        aria-valuetext={`${formattedValue} ${t("units.rainfall")}`}
      />

      <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>
          {formatNumber(RAINFALL_RANGE.min, activeLanguage)}{" "}
          {t("units.rainfall")}
        </span>
        <span>
          {formatNumber(RAINFALL_RANGE.max, activeLanguage)}{" "}
          {t("units.rainfall")}
        </span>
      </div>

      {outOfRange && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-status-warning-border bg-status-warning-soft p-3 text-sm text-status-warning"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            {t("whatif.outOfRangeWarning", {
              min: formatNumber(RAINFALL_RANGE.min, activeLanguage),
              max: formatNumber(RAINFALL_RANGE.max, activeLanguage),
            })}
          </p>
        </div>
      )}
    </div>
  );
}
