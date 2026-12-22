import {
  CircleCheck,
  CircleHelp,
  Droplet,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import {
  StatusCodeSchema,
  type MonitoringPoint,
  type StatusCode,
  type ThresholdsConfig,
} from "@/data/schemas";
import { formatNumber } from "@/lib/format";

export type StatusShape = "circle" | "triangle" | "diamond" | "hollow-circle";

export const STATUS_ORDER: readonly StatusCode[] = [
  "safe",
  "warning",
  "flood",
  "unknown",
] as const;

export interface StatusMeta {
  readonly code: StatusCode;
  readonly labelKey: `status.${StatusCode}`;
  readonly shape: StatusShape;
  readonly colorToken: string;
  readonly colorVar: string;
  readonly textClass: string;
  readonly surfaceClass: string;
  readonly icon: LucideIcon;
}

export const STATUS_META: Record<StatusCode, StatusMeta> = {
  safe: {
    code: "safe",
    labelKey: "status.safe",
    shape: "circle",
    colorToken: "--color-status-safe",
    colorVar: "var(--color-status-safe)",
    textClass: "text-status-safe",
    surfaceClass: "border-status-safe-border bg-status-safe-soft",
    icon: CircleCheck,
  },
  warning: {
    code: "warning",
    labelKey: "status.warning",
    shape: "triangle",
    colorToken: "--color-status-warning",
    colorVar: "var(--color-status-warning)",
    textClass: "text-status-warning",
    surfaceClass: "border-status-warning-border bg-status-warning-soft",
    icon: TriangleAlert,
  },
  flood: {
    code: "flood",
    labelKey: "status.flood",
    shape: "diamond",
    colorToken: "--color-status-flood",
    colorVar: "var(--color-status-flood)",
    textClass: "text-status-flood",
    surfaceClass: "border-status-flood-border bg-status-flood-soft",
    icon: Droplet,
  },
  unknown: {
    code: "unknown",
    labelKey: "status.unknown",
    shape: "hollow-circle",
    colorToken: "--color-status-unknown",
    colorVar: "var(--color-status-unknown)",
    textClass: "text-status-unknown",
    surfaceClass: "border-status-unknown-border bg-status-unknown-soft",
    icon: CircleHelp,
  },
};

export function normalizeStatusCode(status?: string | null): StatusCode {
  if (typeof status !== "string") {
    return "unknown";
  }
  const parsed = StatusCodeSchema.safeParse(status.trim().toLowerCase());
  return parsed.success ? parsed.data : "unknown";
}

export function getStatusMeta(status?: string | null): StatusMeta {
  return STATUS_META[normalizeStatusCode(status)];
}

export function getPointStatus(
  point?: Pick<MonitoringPoint, "latest"> | null,
): StatusCode {
  return normalizeStatusCode(point?.latest?.status);
}

export type StatusThresholdDisplay =
  | { readonly kind: "safe"; readonly value: string }
  | { readonly kind: "warning"; readonly min: string; readonly max: string }
  | { readonly kind: "flood"; readonly value: string }
  | { readonly kind: "none" };

function formatThresholdPercent(value: number, language?: string | null): string {
  return `${formatNumber(value * 100, language, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}%`;
}

function formatThresholdNumber(value: number, language?: string | null): string {
  return formatNumber(value, language, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
}

export function isFullRatioMetric(
  thresholds?: { readonly metric?: string } | null,
): boolean {
  return thresholds?.metric === "full_ratio";
}

export function getStatusThresholdDisplay(
  status: StatusCode,
  thresholds?:
    | (Pick<ThresholdsConfig, "warning_from" | "flood_from"> & {
        readonly metric?: string;
      })
    | null,
  language?: string | null,
): StatusThresholdDisplay {
  if (
    !thresholds ||
    !Number.isFinite(thresholds.warning_from) ||
    !Number.isFinite(thresholds.flood_from) ||
    thresholds.warning_from < 0 ||
    thresholds.flood_from <= thresholds.warning_from
  ) {
    return { kind: "none" };
  }

  const fmt = isFullRatioMetric(thresholds)
    ? formatThresholdPercent
    : formatThresholdNumber;

  switch (status) {
    case "safe":
      return {
        kind: "safe",
        value: fmt(thresholds.warning_from, language),
      };
    case "warning":
      return {
        kind: "warning",
        min: fmt(thresholds.warning_from, language),
        max: fmt(thresholds.flood_from, language),
      };
    case "flood":
      return {
        kind: "flood",
        value: fmt(thresholds.flood_from, language),
      };
    case "unknown":
      return { kind: "none" };
  }
}
