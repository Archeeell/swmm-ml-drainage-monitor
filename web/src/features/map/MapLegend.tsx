import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { SimulationBadge } from "@/components/StatusBadge";
import { StatusMarker } from "@/components/StatusMarker";
import type { StatusCode, ThresholdsConfig } from "@/data";
import {
  STATUS_ORDER,
  getStatusMeta,
  getStatusThresholdDisplay,
  isFullRatioMetric,
} from "@/lib/status";
import { cn } from "@/lib/utils";

function ThresholdRangeText({
  status,
  thresholds,
}: {
  status: StatusCode;
  thresholds?: ThresholdsConfig | null;
}) {
  const { i18n, t } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;
  const display = getStatusThresholdDisplay(status, thresholds, activeLanguage);

  switch (display.kind) {
    case "safe":
      return <>{t("legend.rangeSafe", { value: display.value })}</>;
    case "warning":
      return (
        <>{t("legend.rangeWarning", { min: display.min, max: display.max })}</>
      );
    case "flood":
      return (
        <>
          {t(
            isFullRatioMetric(thresholds)
              ? "legend.rangeFloodRatio"
              : "legend.rangeFlood",
            { value: display.value },
          )}
        </>
      );
    case "none":
      return null;
  }
}

function LegendList({
  thresholds,
  className,
}: {
  thresholds?: ThresholdsConfig | null;
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <ul className={cn("flex flex-col gap-2", className)}>
      {STATUS_ORDER.map((status) => {
        const meta = getStatusMeta(status);
        return (
          <li key={status} className="flex items-center gap-3">
            <StatusMarker status={status} size={20} />
            <span className="flex-1 whitespace-nowrap text-sm font-medium text-foreground">
              {t(meta.labelKey)}
            </span>
            {thresholds && status !== "unknown" && (
              <span className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                <ThresholdRangeText status={status} thresholds={thresholds} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface MapLegendProps {
  thresholds?: ThresholdsConfig | null;
  simulated?: boolean;
  className?: string;
}

export function MapLegend({
  thresholds,
  simulated = false,
  className,
}: MapLegendProps) {
  const { t } = useTranslation();
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "w-max min-w-52 rounded-xl border border-border bg-card p-4 shadow-float",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-sm font-semibold text-foreground">
          {t("legend.title")}
        </h2>
        {simulated && <SimulationBadge size="sm" />}
      </div>
      <p className="text-xs text-muted-foreground">
        {isFullRatioMetric(thresholds)
          ? t("legend.unitRatio")
          : t("legend.unit")}
      </p>
      <LegendList thresholds={thresholds} className="mt-3" />
    </section>
  );
}

export interface MapLegendChipProps {
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  thresholds?: ThresholdsConfig | null;
  simulated?: boolean;
  className?: string;
}

export function MapLegendChip({
  expanded,
  onExpandedChange,
  thresholds,
  simulated = false,
  className,
}: MapLegendChipProps) {
  const { t } = useTranslation();
  const panelId = useId();

  return (
    <div className={cn("flex flex-col items-start gap-2", className)}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        aria-label={expanded ? t("legend.hide") : t("legend.show")}
        onClick={() => {
          onExpandedChange(!expanded);
        }}
        className="flex h-10 items-center gap-2 rounded-full border border-border bg-card px-3 text-sm font-medium text-foreground shadow-float outline-none transition-colors duration-150 hover:bg-subtle focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <span aria-hidden="true" className="flex items-center -space-x-1">
          {STATUS_ORDER.map((status) => (
            <StatusMarker key={status} status={status} size={16} glyph={false} />
          ))}
        </span>
        <span>{t("legend.title")}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 text-muted-foreground transition-transform duration-150",
            expanded && "rotate-180",
          )}
        />
      </button>

      {expanded && (
        <div
          id={panelId}
          className="w-max min-w-52 rounded-xl border border-border bg-card p-4 shadow-float"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {isFullRatioMetric(thresholds)
                ? t("legend.unitRatio")
                : t("legend.unit")}
            </p>
            {simulated && <SimulationBadge size="sm" />}
          </div>
          <LegendList thresholds={thresholds} className="mt-3" />
        </div>
      )}
    </div>
  );
}
