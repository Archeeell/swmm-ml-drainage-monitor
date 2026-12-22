import { describe, expect, it } from "vitest";
import rawParamsSchema from "../../../shared/params.schema.json";
import {
  ApiMetaSchema,
  BALI_BOUNDS,
  PARAMS_SCHEMA,
  RAINFALL_RANGE,
  STATIC_PARAM_SPECS,
  StaticParamsSchema,
  WhatIfPredictResponseSchema,
  isWithinBounds,
} from "@/data/schemas";

describe("parameter schema and Bali bounds", () => {
  it("loads static and dynamic parameter specs from shared/params.schema.json", () => {
    expect(PARAMS_SCHEMA.version).toBe(rawParamsSchema.version);
    expect(STATIC_PARAM_SPECS).toHaveLength(rawParamsSchema.static.length);
    expect(RAINFALL_RANGE.min).toBe(rawParamsSchema.dynamic.min);
    expect(RAINFALL_RANGE.max).toBe(rawParamsSchema.dynamic.max);
    expect(RAINFALL_RANGE.unit).toBe("mm/h");
  });

  it("validates static parameters strictly against schema keys and ranges", () => {
    const valid: Record<string, number> = {};
    for (const spec of STATIC_PARAM_SPECS) {
      valid[spec.key] = (spec.min + spec.max) / 2;
    }
    expect(StaticParamsSchema.safeParse(valid).success).toBe(true);

    const firstSpec = STATIC_PARAM_SPECS[0];
    expect(firstSpec).toBeDefined();
    if (!firstSpec) return;

    const outOfRange = { ...valid, [firstSpec.key]: firstSpec.max + 10 };
    expect(StaticParamsSchema.safeParse(outOfRange).success).toBe(false);

    const extraKey = { ...valid, unexpected_field: 1 };
    expect(StaticParamsSchema.safeParse(extraKey).success).toBe(false);

    const missingKey = Object.fromEntries(
      Object.entries(valid).filter(([key]) => key !== firstSpec.key),
    );
    expect(StaticParamsSchema.safeParse(missingKey).success).toBe(false);
  });

  it("checks Bali bounding box accurately", () => {
    expect(isWithinBounds(-8.65, 115.216, BALI_BOUNDS)).toBe(true);
    expect(isWithinBounds(-6.2, 106.8, BALI_BOUNDS)).toBe(false);
  });

  it("keeps static keys aligned with model_input_order and non-empty EN/ID labels", () => {
    expect(STATIC_PARAM_SPECS.map((spec) => spec.key)).toEqual(
      rawParamsSchema.model_input_order.slice(0, -1),
    );
    expect(PARAMS_SCHEMA.dynamic.key).toBe(
      rawParamsSchema.model_input_order[
        rawParamsSchema.model_input_order.length - 1
      ],
    );
    for (const spec of STATIC_PARAM_SPECS) {
      expect(spec.min).toBeLessThan(spec.max);
      expect(spec.step).toBeLessThanOrEqual(spec.max - spec.min + 1e-12);
      expect(spec.label.en.trim().length).toBeGreaterThan(0);
      expect(spec.label.id.trim().length).toBeGreaterThan(0);
    }
  });

  it("rejects exact boundary violations and non-finite values in StaticParamsSchema", () => {
    const valid: Record<string, number> = {};
    for (const spec of STATIC_PARAM_SPECS) {
      valid[spec.key] = spec.min;
    }
    expect(StaticParamsSchema.safeParse(valid).success).toBe(true);

    for (const spec of STATIC_PARAM_SPECS) {
      valid[spec.key] = spec.max;
    }
    expect(StaticParamsSchema.safeParse(valid).success).toBe(true);

    for (const spec of STATIC_PARAM_SPECS) {
      expect(
        StaticParamsSchema.safeParse({
          ...valid,
          [spec.key]: spec.min - spec.step,
        }).success,
        `${spec.key} below min`,
      ).toBe(false);
      expect(
        StaticParamsSchema.safeParse({
          ...valid,
          [spec.key]: spec.max + spec.step,
        }).success,
        `${spec.key} above max`,
      ).toBe(false);
      expect(
        StaticParamsSchema.safeParse({
          ...valid,
          [spec.key]: Number.NaN,
        }).success,
        `${spec.key} NaN`,
      ).toBe(false);
      expect(
        StaticParamsSchema.safeParse({
          ...valid,
          [spec.key]: Number.POSITIVE_INFINITY,
        }).success,
        `${spec.key} Infinity`,
      ).toBe(false);
    }
  });

  it("restricts channel_roughness to the model-supported range", () => {
    const spec = STATIC_PARAM_SPECS.find(
      (candidate) => candidate.key === "channel_roughness",
    );
    expect(spec?.min).toBe(0.025);
    expect(spec?.max).toBe(0.0251);

    const base: Record<string, number> = {};
    for (const paramSpec of STATIC_PARAM_SPECS) {
      base[paramSpec.key] =
        paramSpec.key === "channel_roughness"
          ? 0.025
          : (paramSpec.min + paramSpec.max) / 2;
    }
    expect(StaticParamsSchema.safeParse(base).success).toBe(true);
    expect(
      StaticParamsSchema.safeParse({ ...base, channel_roughness: 0.0251 })
        .success,
    ).toBe(true);
    expect(
      StaticParamsSchema.safeParse({ ...base, channel_roughness: 0.0249 })
        .success,
    ).toBe(false);
    expect(
      StaticParamsSchema.safeParse({ ...base, channel_roughness: 0.0252 })
        .success,
    ).toBe(false);
  });

  it("accepts nullable optional model fields returned by FastAPI stub mode", () => {
    const metaResult = ApiMetaSchema.safeParse({
      model: {
        kind: "stub",
        version: "stub-0",
        is_stub: true,
        architecture: null,
        threshold: null,
      },
      params_schema_version: PARAMS_SCHEMA.version,
      rainfall_range: RAINFALL_RANGE,
      thresholds: {
        metric: "overflow_rate_m3s",
        unit: "m3/s",
        warning_from: 0.001,
        flood_from: 0.05,
        provisional: true,
      },
      bounds: BALI_BOUNDS,
      max_points: 20,
    });
    expect(metaResult.success).toBe(true);

    const predictResult = WhatIfPredictResponseSchema.safeParse({
      rainfall_intensity: 80,
      out_of_range: false,
      model: {
        kind: "stub",
        version: "stub-0",
        is_stub: true,
        architecture: null,
        threshold: null,
      },
      computed_at: "2026-12-21T06:20:08.467531Z",
      predictions: [
        {
          point_id: "pt-1",
          overflow_rate_m3s: 0.478991,
          status: "flood",
          prediction_state: "ok",
          priority_order: null,
          junctions: null,
          rain_summary: null,
          out_of_range_features: null,
        },
      ],
    });
    expect(predictResult.success).toBe(true);
  });
});
