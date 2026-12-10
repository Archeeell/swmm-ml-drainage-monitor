import { describe, expect, it } from "vitest";
import {
  formatCoordinate,
  formatNumber,
  formatOverflowRate,
  formatRainfall,
  getIntlLocale,
} from "@/lib/format";

describe("Intl number and unit formatting", () => {
  it("maps active language to Intl locale", () => {
    expect(getIntlLocale("id")).toBe("id-ID");
    expect(getIntlLocale("en")).toBe("en-US");
  });

  it("formats numbers using active locale separators", () => {
    expect(formatNumber(1234.5, "id")).toBe("1.234,5");
    expect(formatNumber(1234.5, "en")).toBe("1,234.5");
  });

  it("keeps technical units identical in both languages", () => {
    expect(formatOverflowRate(0.05, "id")).toBe("0,050 m3/s");
    expect(formatOverflowRate(0.05, "en")).toBe("0.050 m3/s");
    expect(formatRainfall(80.5, "id")).toBe("80,5 mm/h");
    expect(formatRainfall(80.5, "en")).toBe("80.5 mm/h");
  });

  it("formats coordinates with 4 decimal places", () => {
    expect(formatCoordinate(-8.65, "id")).toBe("-8,6500");
    expect(formatCoordinate(-8.65, "en")).toBe("-8.6500");
  });
});
