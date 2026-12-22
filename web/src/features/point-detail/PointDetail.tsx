import { useId, useMemo } from "react";
import { ChevronLeft, Clock, CloudRain, MapPin, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DemoDataBadge,
  StaleBadge,
  StatusBadge,
} from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import type { DataSource, MonitoringPoint, ThresholdsConfig } from "@/data";
import { HistoryChart } from "@/features/history/HistoryChart";
import type { UseWhatIfResult } from "@/features/what-if/useWhatIf";
import { WhatIfPanel } from "@/features/what-if/WhatIfPanel";
import {
  formatCoordinate,
  formatNumber,
  formatOverflowRate,
} from "@/lib/format";
import {
  getPointStatus,
  getStatusMeta,
  getStatusThresholdDisplay,
  isFullRatioMetric,
} from "@/lib/status";
import {
  formatRelativeAge,
  formatWitaDate,
  formatWitaTime,
  isStaleTimestamp,
} from "@/lib/time";
import { cn } from "@/lib/utils";
import type { SheetSnap } from "@/features/point-detail/sheetSnaps";
import { JunctionBreakdown } from "@/features/point-detail/JunctionBreakdown";
import { ParamList } from "@/features/point-detail/ParamList";

export type PanelVariant = "panel" | "sheet";

export interface PointDetailProps {
  point: MonitoringPoint;
  thresholds?: ThresholdsConfig | null;
  dataSource?: DataSource;
  whatIf?: UseWhatIfResult;
  isApiWaking?: boolean;
  variant: PanelVariant;
  sheetSnap?: SheetSnap;
  onClose: () => void;
  now?: Date;
}

function formatRateValue(value: number, language?: string | null): string {
  return formatNumber(value, language, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

export function PointDetail({
  point,
  thresholds,
  dataSource,
  whatIf,
  isApiWaking = false,
  variant,
  sheetSnap = "half",
  onClose,
  now,
}: PointDetailProps) {
  const { i18n, t } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;
  const headingId = useId();
  const referenceNow = useMemo(() => now ?? new Date(), [now]);

  const sheet = variant === "sheet";
  const isPeek = sheet && sheetSnap === "peek";
  const gutter = sheet ? "px-4" : "px-5";
  const inset = sheet ? "mx-4" : "mx-5";

  const status = getPointStatus(point);
  const statusMeta = getStatusMeta(status);
  const StatusIcon = statusMeta.icon;
  const latest = point.latest;
  const isDemo = point.is_demo || point.is_stub || Boolean(latest?.is_stub);
  const isStale = latest?.updated_at
    ? isStaleTimestamp(latest.updated_at, referenceNow, 3)
    : false;

  const thresholdDisplay = getStatusThresholdDisplay(
    status,
    thresholds,
    activeLanguage,
  );
  const ratioMetric = isFullRatioMetric(thresholds);
  let contextMessage: string | null = null;
  if (status === "unknown") {
    contextMessage = t("point.context.unknown");
  } else if (thresholdDisplay.kind === "safe") {
    contextMessage = t(
      ratioMetric ? "point.context.safeRatio" : "point.context.safe",
      { limit: thresholdDisplay.value },
    );
  } else if (thresholdDisplay.kind === "warning") {
    contextMessage = t(
      ratioMetric ? "point.context.warningRatio" : "point.context.warning",
      {
        min: thresholdDisplay.min,
        max: thresholdDisplay.max,
        limit: thresholdDisplay.min,
      },
    );
  } else if (thresholdDisplay.kind === "flood") {
    contextMessage = t(
      ratioMetric ? "point.context.floodRatio" : "point.context.flood",
      { limit: thresholdDisplay.value },
    );
  }

  const formattedCoords = `${formatCoordinate(point.lat, activeLanguage)}, ${formatCoordinate(point.lng, activeLanguage)}`;

  return (
    <article
      aria-labelledby={headingId}
      className={cn("flex flex-col", isPeek ? "pb-2" : "pb-6")}
    >
      {sheet ? (
        <div className={cn("flex flex-col gap-2 pt-1", gutter)}>
          <div className="flex items-start gap-2">
            <h2
              id={headingId}
              className={cn(
                "min-w-0 flex-1 text-base leading-6 font-semibold text-foreground",
                isPeek && "truncate",
              )}
            >
              {point.name}
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t("point.closeDetail")}
              title={t("point.closeDetail")}
              onClick={onClose}
              className="-mt-1 -mr-2 size-8 shrink-0 p-0 text-muted-foreground"
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusBadge status={status} size="md" />
            <p className="whitespace-nowrap">
              {latest ? (
                <span className="text-lg font-semibold text-foreground tabular-nums">
                  {formatOverflowRate(latest.overflow_rate_m3s, activeLanguage)}
                </span>
              ) : (
                <span className="text-lg font-semibold text-muted-foreground">
                  —
                </span>
              )}
            </p>
          </div>

          {!isPeek && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="sr-only">{t("point.coordinates")}: </span>
              <span>{formattedCoords}</span>
            </p>
          )}
        </div>
      ) : (
        <div className={cn("flex flex-col gap-2 pt-3", gutter)}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label={t("point.closeDetail")}
            className="-ml-2 self-start text-muted-foreground"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            {t("point.backToAll")}
          </Button>
          <h2
            id={headingId}
            className="text-xl leading-7 font-semibold tracking-tight text-foreground"
          >
            {point.name}
          </h2>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="sr-only">{t("point.coordinates")}: </span>
            <span>{formattedCoords}</span>
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <StatusBadge status={status} size="lg" />
            {isDemo && <DemoDataBadge size="lg" />}
          </div>
        </div>
      )}

      {!isPeek && (
        <>
          <section
            aria-label={t("point.predictedRate")}
            className={cn(
              "rounded-xl border p-4",
              statusMeta.surfaceClass,
              sheet ? "mt-4" : "mt-4",
              inset,
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-muted-foreground">
                {t("point.predictedRate")}
              </p>
              {sheet && isDemo && <DemoDataBadge size="sm" />}
            </div>

            {!sheet && (
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl leading-11 font-semibold tracking-tight text-foreground tabular-nums">
                  {latest
                    ? formatRateValue(latest.overflow_rate_m3s, activeLanguage)
                    : "—"}
                </span>
                <span className="text-base font-medium text-muted-foreground">
                  {t("units.overflowRate")}
                </span>
              </p>
            )}

            {contextMessage && (
              <p
                className={cn(
                  "flex items-center gap-2 text-sm font-medium",
                  !sheet ? "mt-2" : "mt-1.5",
                  statusMeta.textClass,
                )}
              >
                <StatusIcon aria-hidden="true" className="size-4 shrink-0" />
                <span>{contextMessage}</span>
              </p>
            )}
          </section>

          <dl
            className={cn(
              "mt-3 divide-y divide-border rounded-xl border border-border",
              inset,
            )}
          >
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                <CloudRain aria-hidden="true" className="size-4 shrink-0" />
                <span>{t("point.rainfall")}</span>
              </dt>
              <dd className="whitespace-nowrap text-base font-semibold text-foreground tabular-nums">
                {latest ? (
                  <>
                    {formatNumber(latest.rainfall_intensity, activeLanguage, {
                      maximumFractionDigits: 1,
                    })}{" "}
                    <span className="text-sm font-medium text-muted-foreground">
                      {t("units.rainfall")}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3">
              <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                <Clock aria-hidden="true" className="size-4 shrink-0" />
                <span>{t("point.lastUpdate")}</span>
              </dt>
              <dd className="whitespace-nowrap text-base font-semibold text-foreground tabular-nums">
                {latest ? (
                  <time dateTime={latest.updated_at}>
                    {formatWitaTime(latest.updated_at, activeLanguage)}{" "}
                    {t("units.timezone")}
                  </time>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </dd>
              <dd className="col-span-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {latest
                    ? `${formatWitaDate(latest.updated_at, activeLanguage)} · ${formatRelativeAge(latest.updated_at, referenceNow, activeLanguage)}`
                    : t("point.noReadingYet")}
                </span>
                {isStale && <StaleBadge size="sm" />}
              </dd>
            </div>
          </dl>

          <HistoryChart
            pointId={point.id}
            thresholds={thresholds}
            dataSource={dataSource}
            refreshKey={latest?.updated_at ?? null}
            variant={variant}
          />

          {whatIf && (
            <WhatIfPanel
              whatIf={whatIf}
              isApiWaking={isApiWaking}
              defaultRainfall={
                latest ? Math.round(latest.rainfall_intensity) : 50
              }
              className={cn("mt-4", inset)}
            />
          )}

          {latest && (
            <JunctionBreakdown
              junctions={latest.junctions}
              predictionState={latest.prediction_state}
              rainSummary={latest.rain_summary}
              outOfRangeFeatures={latest.out_of_range_features}
              className={cn("mt-4", inset)}
            />
          )}

          <ParamList params={point.params} className={cn("mt-6", gutter)} />
        </>
      )}
    </article>
  );
}
