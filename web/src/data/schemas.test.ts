import { describe, expect, it } from "vitest";
import rawParamsSchema from "../../../shared/params.schema.json";
import {
  BALI_BOUNDS,
  PARAMS_SCHEMA,
  RAINFALL_RANGE,
  STATIC_PARAM_SPECS,
  StaticParamsSchema,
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
      expect(spec.step).toBeLessThanOrEqual(spec.max - spec.min);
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
});
