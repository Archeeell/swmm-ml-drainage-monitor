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
  outOfRange?: boolean;
  disabled?: boolean;
}

/**
 * Rainfall intensity slider for what-if simulation.
 *
 * Bounded to the training range from params.schema.json (dynamically confirmed by GET /meta).
 * Calls onChange with ~300ms debounce (handled by parent useWhatIf hook).
 */
export function WhatIfSlider({
  value,
  onChange,
  isLoading = false,
  outOfRange = false,
  disabled = false,
}: WhatIfSliderProps) {
  const { t, i18n } = useTranslation();

  const handleValueChange = (values: number[]) => {
    const newValue = values[0];
    if (newValue !== undefined) {
      onChange(newValue);
    }
  };

  const formattedValue = formatNumber(value, i18n.language, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="rainfall-slider" className="text-sm font-medium">
          {t("whatif.rainfallLabel")}
        </Label>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>{t("whatif.currentValue", { value: formattedValue })}</span>
          {isLoading && (
            <Loader2 className="h-3 w-3 animate-spin" aria-label={t("whatif.predicting")} />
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

      <div className="flex justify-between text-xs text-muted-foreground">
        <span>
          {formatNumber(RAINFALL_RANGE.min, i18n.language)} {t("units.rainfall")}
        </span>
        <span>
          {formatNumber(RAINFALL_RANGE.max, i18n.language)} {t("units.rainfall")}
        </span>
      </div>

      {outOfRange && (
        <div className="flex items-start gap-2 rounded-md bg-warning/10 p-3 text-sm text-warning-foreground">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            {t("whatif.outOfRangeWarning", {
              min: RAINFALL_RANGE.min,
              max: RAINFALL_RANGE.max,
            })}
          </p>
        </div>
      )}
    </div>
  );
}
