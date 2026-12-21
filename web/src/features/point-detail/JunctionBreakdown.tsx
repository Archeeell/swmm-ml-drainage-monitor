import { useTranslation } from "react-i18next";
import { StatusBadge } from "@/components/StatusBadge";
import type {
  JunctionPrediction,
  OutOfRangeFeature,
  PredictionState,
  RainSummary,
} from "@/data";
import { formatNumber, formatOverflowRate } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface JunctionBreakdownProps {
  junctions?: JunctionPrediction[];
  predictionState?: PredictionState;
  rainSummary?: RainSummary | null;
  outOfRangeFeatures?: OutOfRangeFeature[];
  className?: string;
}

export function JunctionBreakdown({
  junctions,
  predictionState,
  rainSummary,
  outOfRangeFeatures,
  className,
}: JunctionBreakdownProps) {
  const { i18n, t } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;

  const hasJunctions = Boolean(junctions && junctions.length > 0);
  const showNoRain = predictionState === "no_rain";
  const showOod =
    predictionState === "out_of_range" ||
    Boolean(outOfRangeFeatures && outOfRangeFeatures.length > 0);

  if (!hasJunctions && !showNoRain && !showOod) {
    return null;
  }

  return (
    <section
      aria-label={t("point.junctionBreakdown")}
      className={cn("rounded-xl border border-border p-4", className)}
    >
      <h3 className="text-sm font-semibold text-foreground">
        {t("point.junctionBreakdown")}
      </h3>

      {showNoRain && (
        <p className="mt-2 text-xs text-muted-foreground">
          {t("point.noRainNote")}
        </p>
      )}

      {showOod && (
        <div className="mt-2 space-y-1 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">{t("point.oodNote")}</p>
          {outOfRangeFeatures && outOfRangeFeatures.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 tabular-nums">
              {outOfRangeFeatures.slice(0, 4).map((item, idx) => (
                <li
                  key={`${item.junction_id ?? "site"}-${item.feature}-${String(idx)}`}
                >
                  {item.junction_id ? `${item.junction_id}.` : ""}
                  {item.feature}:{" "}
                  {formatNumber(item.value, activeLanguage, {
                    maximumFractionDigits: 4,
                  })}{" "}
                  (
                  {formatNumber(item.training_range[0], activeLanguage, {
                    maximumFractionDigits: 4,
                  })}
                  –
                  {formatNumber(item.training_range[1], activeLanguage, {
                    maximumFractionDigits: 4,
                  })}
                  )
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {hasJunctions && junctions && (
        <div className="mt-3 space-y-2">
          {junctions.map((j) => (
            <div
              key={j.junction_id}
              className="rounded-lg border border-border/70 bg-muted/30 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground tabular-nums">
                  {j.junction_id}
                </span>
                <StatusBadge status={j.status} size="sm" />
              </div>

              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-1">
                  <dt className="text-muted-foreground">
                    {t("point.junctionProbability")}
                  </dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatNumber(j.flood_probability * 100, activeLanguage, {
                      maximumFractionDigits: 1,
                    })}
                    %
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <dt className="text-muted-foreground">
                    {t("point.junctionRatio")}
                  </dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatNumber(j.full_ratio, activeLanguage, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <dt className="text-muted-foreground">
                    {t("point.junctionPeak")}
                  </dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatOverflowRate(
                      j.peak_flooding_rate_m3s,
                      activeLanguage,
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <dt className="text-muted-foreground">
                    {t("point.junctionVolume")}
                  </dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatNumber(j.volume_m3, activeLanguage, {
                      maximumFractionDigits: 1,
                    })}{" "}
                    m³
                  </dd>
                </div>
                <div className="col-span-2 flex items-center justify-between gap-1">
                  <dt className="text-muted-foreground">
                    {t("point.junctionDuration")}
                  </dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatNumber(j.duration_min, activeLanguage, {
                      maximumFractionDigits: 1,
                    })}{" "}
                    min
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      )}

      {rainSummary?.source === "synthetic_6h_design_storm" && (
        <p className="mt-3 text-xs text-muted-foreground">
          {t("point.syntheticRainNote")}
        </p>
      )}
    </section>
  );
}
