import { describe, expect, it } from "vitest";
import {
  formatRelativeAge,
  formatWitaDateTime,
  formatWitaDayMonth,
  formatWitaTime,
  isStaleTimestamp,
} from "@/lib/time";

describe("WITA (Asia/Makassar) time formatting", () => {
  it("converts UTC timestamps to UTC+8 WITA", () => {
    const utcIso = "2026-12-10T04:30:00Z";
    expect(formatWitaTime(utcIso, "en")).toBe("12:30");
    expect(formatWitaTime(utcIso, "id")).toBe("12.30");
    expect(formatWitaDateTime(utcIso, "en")).toContain("WITA");
    expect(formatWitaDateTime(utcIso, "id")).toContain("WITA");
  });

  it("formats midnight in WITA using 00:xx rather than 24:xx", () => {
    const midnightWitaInUtc = "2026-12-10T16:05:00Z";
    expect(formatWitaTime(midnightWitaInUtc, "en")).toBe("00:05");
  });

  it("formats the day and month in WITA for chart axes", () => {
    const utcIso = "2026-12-10T20:30:00Z"; // 11 Dec, 04:30 WITA
    expect(formatWitaDayMonth(utcIso, "en")).toBe("Dec 11");
    expect(formatWitaDayMonth(utcIso, "id")).toBe("11 Des");
  });

  it("detects stale timestamps older than 3 hours", () => {
    const now = new Date("2026-12-10T10:00:00Z");
    expect(isStaleTimestamp("2026-12-10T08:00:00Z", now)).toBe(false);
    expect(isStaleTimestamp("2026-12-10T06:59:59Z", now)).toBe(true);
  });

  it("throws on invalid timestamps", () => {
    expect(() => formatWitaTime("not-a-date", "en")).toThrow(RangeError);
  });

  it("formats relative age in English and Indonesian", () => {
    const now = new Date("2026-12-10T10:00:00Z");
    const fourHoursAgo = "2026-12-10T06:00:00Z";
    expect(formatRelativeAge(fourHoursAgo, now, "en")).toContain("4 hours ago");
    expect(formatRelativeAge(fourHoursAgo, now, "id")).toContain("4 jam");
  });
});
