import { describe, expect, it } from "vitest";
import { BALI_BOUNDS, STATIC_PARAM_SPECS, type ParamSpec } from "@/data";
import {
  buildAddPointFormSchema,
  buildInitialAddPointValues,
  parseLocaleDecimal,
  toCreatePointInput,
  type AddPointFormValues,
} from "@/features/add-point/schema";

const CUSTOM_SPECS: readonly ParamSpec[] = [
  {
    key: "culvert_diameter",
    label: { en: "Culvert diameter", id: "Diameter gorong-gorong" },
    unit: "m",
    min: 0.5,
    max: 2.5,
    step: 0.25,
  },
  {
    key: "roughness_index",
    label: { en: "Roughness index", id: "Indeks kekasaran" },
    unit: "",
    min: 1,
    max: 10,
    step: 1,
  },
];

function midpointFormValues(
  specs: readonly ParamSpec[] = STATIC_PARAM_SPECS,
): AddPointFormValues {
  const params: Record<string, string> = {};
  for (const spec of specs) {
    params[spec.key] = String((spec.min + spec.max) / 2);
  }
  return {
    name: "Jl. Test - Point",
    lat: -8.665,
    lng: 115.216,
    params,
    passcode: "test-pass",
  };
}

function issueMessagesForPath(
  issues: readonly { path: PropertyKey[]; message: string }[],
  path: readonly PropertyKey[],
): string[] {
  return issues
    .filter(
      (issue) =>
        issue.path.length === path.length &&
        issue.path.every((segment, index) => segment === path[index]),
    )
    .map((issue) => issue.message);
}

describe("parseLocaleDecimal", () => {
  it("returns null for empty or whitespace-only input", () => {
    expect(parseLocaleDecimal("")).toBeNull();
    expect(parseLocaleDecimal("   \t ")).toBeNull();
  });

  it("parses period and comma decimals and leading/trailing dots", () => {
    expect(parseLocaleDecimal("1.5")).toBe(1.5);
    expect(parseLocaleDecimal("1,5")).toBe(1.5);
    expect(parseLocaleDecimal(" 0,016 ")).toBe(0.016);
    expect(parseLocaleDecimal(".5")).toBe(0.5);
    expect(parseLocaleDecimal(",25")).toBe(0.25);
    expect(parseLocaleDecimal("2.")).toBe(2);
    expect(parseLocaleDecimal("-0.5")).toBe(-0.5);
  });

  it("returns NaN for malformed or non-finite numeric strings", () => {
    expect(parseLocaleDecimal("abc")).toBeNaN();
    expect(parseLocaleDecimal("1,2.3")).toBeNaN();
    expect(parseLocaleDecimal("1.2.3")).toBeNaN();
    expect(parseLocaleDecimal("Infinity")).toBeNaN();
    expect(parseLocaleDecimal("NaN")).toBeNaN();
    expect(parseLocaleDecimal("1e5")).toBeNaN();
  });
});

describe("buildInitialAddPointValues", () => {
  it("initializes keys from the shared parameter schema by default", () => {
    const initial = buildInitialAddPointValues();

    expect(initial.name).toBe("");
    expect(initial.lat).toBeNull();
    expect(initial.lng).toBeNull();
    expect(initial.passcode).toBe("");
    expect(Object.keys(initial.params)).toEqual(
      STATIC_PARAM_SPECS.map((spec) => spec.key),
    );
    for (const value of Object.values(initial.params)) {
      expect(value).toBe("");
    }
  });

  it("initializes keys from custom parameter specs", () => {
    const initial = buildInitialAddPointValues(CUSTOM_SPECS);

    expect(Object.keys(initial.params)).toEqual([
      "culvert_diameter",
      "roughness_index",
    ]);
  });
});

describe("buildAddPointFormSchema", () => {
  it("accepts exact min and max boundaries for every shared static parameter", () => {
    const schema = buildAddPointFormSchema();

    for (const spec of STATIC_PARAM_SPECS) {
      const atMin = midpointFormValues();
      atMin.params[spec.key] = String(spec.min);
      expect(schema.safeParse(atMin).success, `${spec.key} min`).toBe(true);

      const atMax = midpointFormValues();
      atMax.params[spec.key] = String(spec.max);
      expect(schema.safeParse(atMax).success, `${spec.key} max`).toBe(true);
    }
  });

  it("rejects out-of-range values below min and above max for every static parameter", () => {
    const schema = buildAddPointFormSchema();

    for (const spec of STATIC_PARAM_SPECS) {
      const belowMin = midpointFormValues();
      belowMin.params[spec.key] = String(spec.min - spec.step);
      const belowResult = schema.safeParse(belowMin);
      expect(belowResult.success, `${spec.key} below min`).toBe(false);
      if (!belowResult.success) {
        expect(
          issueMessagesForPath(belowResult.error.issues, ["params", spec.key]),
        ).toEqual(["param_out_of_range"]);
      }

      const aboveMax = midpointFormValues();
      aboveMax.params[spec.key] = String(spec.max + spec.step);
      const aboveResult = schema.safeParse(aboveMax);
      expect(aboveResult.success, `${spec.key} above max`).toBe(false);
      if (!aboveResult.success) {
        expect(
          issueMessagesForPath(aboveResult.error.issues, ["params", spec.key]),
        ).toEqual(["param_out_of_range"]);
      }
    }
  });

  it("reports required, invalid number, and unknown parameter errors per field", () => {
    const schema = buildAddPointFormSchema();
    const firstSpec = STATIC_PARAM_SPECS[0];
    const secondSpec = STATIC_PARAM_SPECS[1];
    expect(firstSpec).toBeDefined();
    expect(secondSpec).toBeDefined();
    if (!firstSpec || !secondSpec) return;

    const values = midpointFormValues();
    values.params[firstSpec.key] = "   ";
    values.params[secondSpec.key] = "not-a-number";
    values.params["unexpected_param"] = "1.0";

    const result = schema.safeParse(values);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        issueMessagesForPath(result.error.issues, ["params", firstSpec.key]),
      ).toEqual(["param_required"]);
      expect(
        issueMessagesForPath(result.error.issues, ["params", secondSpec.key]),
      ).toEqual(["param_invalid_number"]);
      expect(
        issueMessagesForPath(result.error.issues, [
          "params",
          "unexpected_param",
        ]),
      ).toEqual(["param_invalid_number"]);
    }
  });

  it("validates required name, passcode, coordinates, and Bali bounds", () => {
    const schema = buildAddPointFormSchema();

    const missing = buildInitialAddPointValues();
    const missingResult = schema.safeParse(missing);
    expect(missingResult.success).toBe(false);
    if (!missingResult.success) {
      expect(issueMessagesForPath(missingResult.error.issues, ["name"])).toEqual([
        "name_required",
      ]);
      expect(
        issueMessagesForPath(missingResult.error.issues, ["passcode"]),
      ).toEqual(["passcode_required"]);
      expect(issueMessagesForPath(missingResult.error.issues, ["lat"])).toEqual([
        "location_required",
      ]);
    }

    const outside = midpointFormValues();
    outside.lat = -6.2;
    outside.lng = 106.8;
    const outsideResult = schema.safeParse(outside);
    expect(outsideResult.success).toBe(false);
    if (!outsideResult.success) {
      expect(issueMessagesForPath(outsideResult.error.issues, ["lat"])).toEqual([
        "out_of_bounds",
      ]);
    }

    const onBoundary = midpointFormValues();
    onBoundary.lat = BALI_BOUNDS.south;
    onBoundary.lng = BALI_BOUNDS.east;
    expect(schema.safeParse(onBoundary).success).toBe(true);

    const whitespaceOnly = midpointFormValues();
    whitespaceOnly.name = "   ";
    whitespaceOnly.passcode = "   ";
    const whitespaceResult = schema.safeParse(whitespaceOnly);
    expect(whitespaceResult.success).toBe(false);
    if (!whitespaceResult.success) {
      expect(
        issueMessagesForPath(whitespaceResult.error.issues, ["name"]),
      ).toEqual(["name_required"]);
      expect(
        issueMessagesForPath(whitespaceResult.error.issues, ["passcode"]),
      ).toEqual(["passcode_required"]);
    }
  });

  it("adapts validation dynamically to custom specs and bounds", () => {
    const customBounds = {
      south: -8.7,
      north: -8.6,
      west: 115.1,
      east: 115.3,
    };
    const schema = buildAddPointFormSchema(CUSTOM_SPECS, customBounds);

    const valid = midpointFormValues(CUSTOM_SPECS);
    valid.params["culvert_diameter"] = "1,25";
    valid.params["roughness_index"] = "5";
    expect(schema.safeParse(valid).success).toBe(true);

    const payload = toCreatePointInput(valid, CUSTOM_SPECS);
    expect(payload).toEqual({
      name: "Jl. Test - Point",
      lat: -8.665,
      lng: 115.216,
      params: {
        culvert_diameter: 1.25,
        roughness_index: 5,
      },
    });

    const withOldKey = midpointFormValues(CUSTOM_SPECS);
    withOldKey.params["land_slope"] = "1.5";
    const oldKeyResult = schema.safeParse(withOldKey);
    expect(oldKeyResult.success).toBe(false);
    if (!oldKeyResult.success) {
      expect(
        issueMessagesForPath(oldKeyResult.error.issues, [
          "params",
          "land_slope",
        ]),
      ).toEqual(["param_invalid_number"]);
    }

    const outOfCustomBounds = midpointFormValues(CUSTOM_SPECS);
    outOfCustomBounds.lat = -8.5;
    outOfCustomBounds.lng = 115.2;
    const boundsResult = schema.safeParse(outOfCustomBounds);
    expect(boundsResult.success).toBe(false);
    if (!boundsResult.success) {
      expect(issueMessagesForPath(boundsResult.error.issues, ["lat"])).toEqual([
        "out_of_bounds",
      ]);
    }
  });
});

describe("toCreatePointInput", () => {
  it("trims name, parses comma decimals, and throws on missing coordinates or invalid params", () => {
    const values = midpointFormValues(CUSTOM_SPECS);
    values.name = "  Jl. Pemogan  ";
    values.params["culvert_diameter"] = "0,75";
    values.params["roughness_index"] = "3";

    expect(toCreatePointInput(values, CUSTOM_SPECS)).toEqual({
      name: "Jl. Pemogan",
      lat: -8.665,
      lng: 115.216,
      params: {
        culvert_diameter: 0.75,
        roughness_index: 3,
      },
    });

    expect(() =>
      toCreatePointInput({ ...values, lat: null }, CUSTOM_SPECS),
    ).toThrow(/Coordinates are required/);

    expect(() =>
      toCreatePointInput(
        {
          ...values,
          params: { ...values.params, culvert_diameter: "invalid" },
        },
        CUSTOM_SPECS,
      ),
    ).toThrow(/culvert_diameter/);
  });
});
