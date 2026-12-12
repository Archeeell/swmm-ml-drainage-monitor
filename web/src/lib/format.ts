import { normalizeLanguage } from "@/lib/i18n";

export function getIntlLocale(language?: string | null): string {
  return normalizeLanguage(language) === "en" ? "en-US" : "id-ID";
}

export function formatNumber(
  value: number,
  language?: string | null,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(getIntlLocale(language), options).format(value);
}

export function formatOverflowRate(
  value: number,
  language?: string | null,
): string {
  const formatted = formatNumber(value, language, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
  return `${formatted} m3/s`;
}

export function formatRainfall(
  value: number,
  language?: string | null,
): string {
  const formatted = formatNumber(value, language, {
    maximumFractionDigits: 1,
  });
  return `${formatted} mm/h`;
}

export function formatCoordinate(
  value: number,
  language?: string | null,
): string {
  return formatNumber(value, language, {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

export function getStepPrecision(step: number): number {
  if (!Number.isFinite(step) || step <= 0) {
    return 0;
  }
  const str = step.toString();
  if (str.includes("e-")) {
    const exp = Number(str.split("e-")[1]);
    return Number.isFinite(exp) ? Math.min(exp, 6) : 0;
  }
  const dotIndex = str.indexOf(".");
  return dotIndex === -1 ? 0 : Math.min(str.length - dotIndex - 1, 6);
}

export function formatParamValue(
  value: number,
  step: number,
  language?: string | null,
): string {
  const digits = getStepPrecision(step);
  return formatNumber(value, language, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
