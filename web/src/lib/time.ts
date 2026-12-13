import { getIntlLocale } from "@/lib/format";

export const WITA_TIME_ZONE = "Asia/Makassar";

export function toDate(input: Date | string | number): Date {
  const date =
    input instanceof Date ? new Date(input.getTime()) : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid timestamp: ${String(input)}`);
  }
  return date;
}

export function formatWitaDateTime(
  input: Date | string | number,
  language?: string | null,
): string {
  const date = toDate(input);
  const formatted = new Intl.DateTimeFormat(getIntlLocale(language), {
    timeZone: WITA_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return `${formatted} WITA`;
}

export function formatWitaTime(
  input: Date | string | number,
  language?: string | null,
): string {
  const date = toDate(input);
  return new Intl.DateTimeFormat(getIntlLocale(language), {
    timeZone: WITA_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function formatWitaDate(
  input: Date | string | number,
  language?: string | null,
): string {
  const date = toDate(input);
  return new Intl.DateTimeFormat(getIntlLocale(language), {
    timeZone: WITA_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}

export function formatWitaDayMonth(
  input: Date | string | number,
  language?: string | null,
): string {
  const date = toDate(input);
  return new Intl.DateTimeFormat(getIntlLocale(language), {
    timeZone: WITA_TIME_ZONE,
    month: "short",
    day: "2-digit",
  }).format(date);
}

export function isStaleTimestamp(
  input: Date | string | number,
  now: Date = new Date(),
  staleThresholdHours = 3,
): boolean {
  const date = toDate(input);
  const ageMs = now.getTime() - date.getTime();
  return ageMs > staleThresholdHours * 60 * 60 * 1000;
}

export function formatRelativeAge(
  input: Date | string | number,
  now: Date = new Date(),
  language?: string | null,
): string {
  const date = toDate(input);
  const diffSeconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  const rtf = new Intl.RelativeTimeFormat(getIntlLocale(language), {
    numeric: "auto",
  });

  if (absSeconds < 60) {
    return rtf.format(0, "minute");
  }
  const diffMinutes = Math.round(diffSeconds / 60);
  if (Math.abs(diffMinutes) < 60) {
    return rtf.format(diffMinutes, "minute");
  }
  const diffHours = Math.round(diffMinutes / 60);
  if (Math.abs(diffHours) < 24) {
    return rtf.format(diffHours, "hour");
  }
  const diffDays = Math.round(diffHours / 24);
  return rtf.format(diffDays, "day");
}
