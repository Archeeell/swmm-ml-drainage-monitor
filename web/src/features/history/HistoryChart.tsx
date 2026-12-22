import { History, RefreshCw } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  DataSource,
  HistoryRange,
  Reading,
  ThresholdsConfig,
} from "@/data";
import { useHistoryReadings } from "@/features/history/useHistoryReadings";
import { formatNumber } from "@/lib/format";
import {
  formatWitaDateTime,
  formatWitaDayMonth,
  formatWitaTime,
} from "@/lib/time";
import { cn } from "@/lib/utils";

export interface HistoryChartProps {
  pointId: string;
  thresholds?: ThresholdsConfig | null;
  dataSource?: DataSource;
  /** Latest reading timestamp; a change refetches the history. */
  refreshKey?: string | null;
  variant: "panel" | "sheet";
}

const RANGE_OPTIONS: readonly {
  value: HistoryRange;
  labelKey: "history.range24h" | "history.range7d";
}[] = [
  { value: "24h", labelKey: "history.range24h" },
  { value: "7d", labelKey: "history.range7d" },
];

interface ChartPoint {
  ts: number;
  rate: number;
}

function toChartPoints(readings: readonly Reading[]): ChartPoint[] {
  return readings
    .map((reading) => ({
      ts: new Date(reading.t).getTime(),
      rate: reading.overflow_rate_m3s,
    }))
    .filter((point) => Number.isFinite(point.ts))
    .sort((a, b) => a.ts - b.ts);
}

function formatRate(value: number, language?: string | null): string {
  return formatNumber(value, language, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function formatThresholdValue(
  value: number,
  language?: string | null,
): string {
  return formatNumber(value, language, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

export function HistoryChart({
  pointId,
  thresholds,
  dataSource,
  refreshKey,
  variant,
}: HistoryChartProps) {
  const { i18n, t } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const titleId = useId();
  const [range, setRange] = useState<HistoryRange>("24h");
  const { readings, isLoading, error, retry } = useHistoryReadings(
    pointId,
    range,
    { ...(dataSource ? { dataSource } : {}), refreshKey },
  );

  const series = useMemo(() => toChartPoints(readings), [readings]);

  const validThresholds = useMemo(() => {
    if (!thresholds || thresholds.metric === "full_ratio") return null;
    const { warning_from, flood_from } = thresholds;
    if (
      !Number.isFinite(warning_from) ||
      !Number.isFinite(flood_from) ||
      warning_from < 0 ||
      flood_from <= warning_from
    ) {
      return null;
    }
    return { warning_from, flood_from };
  }, [thresholds]);

  const chart = useMemo(() => {
    if (series.length === 0) {
      return null;
    }
    const first = series[0];
    const last = series[series.length - 1];
    if (!first || !last) {
      return null;
    }

    const peak = series.reduce((max, point) => Math.max(max, point.rate), 0);
    const thresholdPeak = validThresholds
      ? Math.max(validThresholds.warning_from, validThresholds.flood_from)
      : 0;
    const upperValue = Math.max(peak, thresholdPeak);
    const domainMax = upperValue > 0 ? upperValue * 1.12 : 0.01;
    const span = last.ts - first.ts;
    const padding = span > 0 ? span * 0.03 : 30 * 60 * 1000;

    return {
      first,
      last,
      peak,
      domainMax,
      xDomain: [first.ts - padding, last.ts + padding] as [number, number],
    };
  }, [series, validThresholds]);

  const summary =
    chart === null
      ? ""
      : t("history.summary", {
          count: series.length,
          from: formatWitaDateTime(chart.first.ts, language),
          to: formatWitaDateTime(chart.last.ts, language),
          latest: formatRate(chart.last.rate, language),
          peak: formatRate(chart.peak, language),
          unit: t("units.overflowRate"),
        });

  const tickFormatter = (value: number): string =>
    range === "24h"
      ? formatWitaTime(value, language)
      : formatWitaDayMonth(value, language);

  const labelFormatter = (label: ReactNode): string => {
    const numeric = typeof label === "number" ? label : Number(label);
    return Number.isFinite(numeric)
      ? formatWitaDateTime(numeric, language)
      : "";
  };

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "mt-6 rounded-xl border border-border bg-card p-3 sm:p-4",
        variant === "panel" ? "mx-5" : "mx-4",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3
            id={titleId}
            className="text-sm leading-5 font-semibold text-foreground"
          >
            {t("history.title")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t("history.subtitle")}
          </p>
        </div>

        <div
          role="group"
          aria-label={t("history.rangeLabel")}
          className="inline-flex shrink-0 rounded-lg border border-border bg-muted p-0.5"
        >
          {RANGE_OPTIONS.map((option) => {
            const active = range === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setRange(option.value);
                }}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  active
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(option.labelKey)}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div
          aria-busy="true"
          className="mt-3 flex flex-col gap-2"
        >
          <span role="status" className="sr-only">
            {t("history.loading")}
          </span>
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ) : error !== null ? (
        <div
          role="alert"
          className="mt-3 flex flex-col items-center rounded-lg border border-dashed border-border-strong bg-subtle px-4 py-6 text-center"
        >
          <p className="text-sm font-semibold text-foreground">
            {t("history.errorTitle")}
          </p>
          <p className="mt-1 max-w-64 text-xs text-muted-foreground">
            {t("history.errorBody")}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={retry}
            className="mt-3"
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            {t("common.retry")}
          </Button>
        </div>
      ) : chart === null ? (
        <div
          role="status"
          className="mt-3 flex flex-col items-center rounded-lg border border-dashed border-border-strong bg-subtle px-4 py-6 text-center"
        >
          <span className="grid size-9 place-items-center rounded-full bg-card text-primary shadow-sm">
            <History aria-hidden="true" className="size-4" />
          </span>
          <p className="mt-2 text-sm font-semibold text-foreground">
            {t("history.emptyTitle")}
          </p>
          <p className="mt-1 max-w-64 text-xs text-muted-foreground">
            {t("history.emptyBody")}
          </p>
        </div>
      ) : (
        <>
          <p className="sr-only">{summary}</p>
          <div
            role="img"
            aria-label={summary}
            className="mt-3 h-[180px] w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={series}
                margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
                accessibilityLayer
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--color-border)"
                  vertical={false}
                />
                <XAxis
                  dataKey="ts"
                  type="number"
                  domain={chart.xDomain}
                  tickCount={range === "24h" ? 4 : 5}
                  tickFormatter={tickFormatter}
                  minTickGap={16}
                  tick={{ fontSize: 11, fill: "var(--color-text-muted)" }}
                  axisLine={{ stroke: "var(--color-border)" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, chart.domainMax]}
                  tickCount={4}
                  width={46}
                  tickFormatter={(value: number) =>
                    formatNumber(value, language, {
                      maximumFractionDigits: 3,
                    })
                  }
                  tick={{ fontSize: 11, fill: "var(--color-text-muted)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  separator=": "
                  labelFormatter={labelFormatter}
                  formatter={(value) => [
                    `${formatRate(Number(value), language)} ${t("units.overflowRate")}`,
                    t("history.overflowRate"),
                  ]}
                  contentStyle={{
                    backgroundColor: "var(--color-surface)",
                    border: "1px solid var(--color-border)",
                    borderRadius: 8,
                    fontSize: 12,
                    color: "var(--color-text)",
                  }}
                  labelStyle={{ color: "var(--color-text-muted)" }}
                />
                {validThresholds && (
                  <ReferenceLine
                    y={validThresholds.warning_from}
                    stroke="var(--color-status-warning)"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                )}
                {validThresholds && (
                  <ReferenceLine
                    y={validThresholds.flood_from}
                    stroke="var(--color-status-flood)"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="rate"
                  stroke="var(--color-primary)"
                  strokeWidth={2}
                  dot={series.length === 1 ? { r: 3 } : false}
                  activeDot={{ r: 3 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {validThresholds && (
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block w-4 border-t-2 border-dashed border-status-warning"
                />
                <span>
                  {t("history.warningThreshold")}{" "}
                  {formatThresholdValue(validThresholds.warning_from, language)}{" "}
                  {t("units.overflowRate")}
                </span>
              </li>
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block w-4 border-t-2 border-dashed border-status-flood"
                />
                <span>
                  {t("history.floodThreshold")}{" "}
                  {formatThresholdValue(validThresholds.flood_from, language)}{" "}
                  {t("units.overflowRate")}
                </span>
              </li>
            </ul>
          )}
        </>
      )}
    </section>
  );
}
