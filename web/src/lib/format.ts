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
