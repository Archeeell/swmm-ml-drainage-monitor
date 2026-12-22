import { describe, expect, it } from "vitest";
import {
  STATUS_META,
  STATUS_ORDER,
  getPointStatus,
  getStatusMeta,
  getStatusThresholdDisplay,
  normalizeStatusCode,
} from "@/lib/status";

describe("lib/status", () => {
  it("lists all four status codes in canonical legend order", () => {
    expect(STATUS_ORDER).toEqual(["safe", "warning", "flood", "unknown"]);
  });

  it("maps every status to a distinct non-color shape, token, icon, and i18n label key", () => {
    const shapes = new Set(STATUS_ORDER.map((code) => STATUS_META[code].shape));
    const tokens = new Set(
      STATUS_ORDER.map((code) => STATUS_META[code].colorToken),
    );

    expect(shapes.size).toBe(STATUS_ORDER.length);
    expect(tokens.size).toBe(STATUS_ORDER.length);

    for (const code of STATUS_ORDER) {
      const meta = STATUS_META[code];
      expect(meta.code).toBe(code);
      expect(meta.labelKey).toBe(`status.${code}`);
      expect(meta.colorVar).toBe(`var(${meta.colorToken})`);
      expect(meta.icon).toBeDefined();
    }
  });

  it("normalizes valid status codes and falls back to unknown on invalid input", () => {
    expect(normalizeStatusCode("safe")).toBe("safe");
    expect(normalizeStatusCode("WARNING")).toBe("warning");
    expect(normalizeStatusCode(" flood ")).toBe("flood");
    expect(normalizeStatusCode("unknown")).toBe("unknown");
    expect(normalizeStatusCode("critical")).toBe("unknown");
    expect(normalizeStatusCode("")).toBe("unknown");
    expect(normalizeStatusCode(null)).toBe("unknown");
    expect(normalizeStatusCode(undefined)).toBe("unknown");
  });

  it("returns matching metadata from getStatusMeta even for unrecognized values", () => {
    expect(getStatusMeta("flood")).toBe(STATUS_META.flood);
    expect(getStatusMeta("unexpected")).toBe(STATUS_META.unknown);
    expect(getStatusMeta(null)).toBe(STATUS_META.unknown);
  });

  it("extracts status from a monitoring point safely", () => {
    expect(getPointStatus(null)).toBe("unknown");
    expect(getPointStatus({})).toBe("unknown");
    expect(
      getPointStatus({
        latest: {
          rainfall_intensity: 20,
          overflow_rate_m3s: 0.02,
          status: "warning",
          updated_at: "2026-12-10T04:00:00Z",
          model_version: "stub-0",
          is_stub: true,
        },
      }),
    ).toBe("warning");
  });

  it("formats threshold ranges per active language without hardcoding numbers", () => {
    const thresholds = { warning_from: 0.001, flood_from: 0.05 };

    expect(getStatusThresholdDisplay("safe", thresholds, "en")).toEqual({
      kind: "safe",
      value: "0.001",
    });
    expect(getStatusThresholdDisplay("warning", thresholds, "en")).toEqual({
      kind: "warning",
      min: "0.001",
      max: "0.05",
    });
    expect(getStatusThresholdDisplay("flood", thresholds, "en")).toEqual({
      kind: "flood",
      value: "0.05",
    });
    expect(getStatusThresholdDisplay("unknown", thresholds, "en")).toEqual({
      kind: "none",
    });

    expect(getStatusThresholdDisplay("safe", thresholds, "id")).toEqual({
      kind: "safe",
      value: "0,001",
    });
    expect(getStatusThresholdDisplay("warning", thresholds, "id")).toEqual({
      kind: "warning",
      min: "0,001",
      max: "0,05",
    });
  });

  it("formats full_ratio thresholds as percentages", () => {
    const ratioThresholds = {
      metric: "full_ratio",
      warning_from: 0.7,
      flood_from: 1.0,
    };

    expect(getStatusThresholdDisplay("safe", ratioThresholds, "id")).toEqual({
      kind: "safe",
      value: "70%",
    });
    expect(getStatusThresholdDisplay("warning", ratioThresholds, "en")).toEqual(
      {
        kind: "warning",
        min: "70%",
        max: "100%",
      },
    );
    expect(getStatusThresholdDisplay("flood", ratioThresholds, "id")).toEqual({
      kind: "flood",
      value: "100%",
    });
  });

  it("returns none when thresholds are missing or invalid", () => {
    expect(getStatusThresholdDisplay("safe", null, "en")).toEqual({
      kind: "none",
    });
    expect(
      getStatusThresholdDisplay(
        "warning",
        { warning_from: 0.05, flood_from: 0.01 },
        "en",
      ),
    ).toEqual({ kind: "none" });
    expect(
      getStatusThresholdDisplay(
        "flood",
        { warning_from: -1, flood_from: 0.05 },
        "en",
      ),
    ).toEqual({ kind: "none" });
  });
});
