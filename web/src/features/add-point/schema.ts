import { z } from "zod";
import {
  BALI_BOUNDS,
  isWithinBounds,
  STATIC_PARAM_SPECS,
  type Bounds,
  type CreatePointInput,
  type ParamSpec,
} from "@/data/schemas";

export type AddPointErrorCode =
  | "location_required"
  | "out_of_bounds"
  | "name_required"
  | "param_required"
  | "param_invalid_number"
  | "param_out_of_range"
  | "passcode_required";

export interface AddPointFormValues {
  name: string;
  lat: number | null;
  lng: number | null;
  params: Record<string, string>;
  passcode: string;
}

export function buildInitialAddPointValues(
  specs: readonly ParamSpec[] = STATIC_PARAM_SPECS,
): AddPointFormValues {
  const params: Record<string, string> = {};
  for (const spec of specs) {
    params[spec.key] = "";
  }
  return {
    name: "",
    lat: null,
    lng: null,
    params,
    passcode: "",
  };
}

/**
 * Parse a decimal string entered by the user.
 * Accepts both period (`.`) and comma (`,`) decimal separators for ID/EN locales.
 * Returns `null` when empty, or `NaN` when not a finite number.
 */
export function parseLocaleDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const normalized = trimmed.replace(/\s+/g, "").replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return Number.NaN;
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : Number.NaN;
}

/**
 * Builds the zod schema for the Add Point form strictly from `shared/params.schema.json`
 * specs and the active Bali bounds.
 */
export function buildAddPointFormSchema(
  specs: readonly ParamSpec[] = STATIC_PARAM_SPECS,
  bounds: Bounds = BALI_BOUNDS,
) {
  const allowedKeys = new Set(specs.map((spec) => spec.key));
  const specByKey = new Map(specs.map((spec) => [spec.key, spec]));

  return z
    .object({
      name: z.string().trim().min(1, { error: "name_required" }),
      lat: z.number().nullable(),
      lng: z.number().nullable(),
      params: z.record(z.string(), z.string()),
      passcode: z.string().trim().min(1, { error: "passcode_required" }),
    })
    .superRefine((values, ctx) => {
      for (const spec of specs) {
        const raw = values.params[spec.key] ?? "";
        const parsed = parseLocaleDecimal(raw);
        if (parsed === null) {
          ctx.addIssue({
            code: "custom",
            path: ["params", spec.key],
            message: "param_required",
          });
          continue;
        }
        if (Number.isNaN(parsed)) {
          ctx.addIssue({
            code: "custom",
            path: ["params", spec.key],
            message: "param_invalid_number",
          });
          continue;
        }
        if (parsed < spec.min || parsed > spec.max) {
          ctx.addIssue({
            code: "custom",
            path: ["params", spec.key],
            message: "param_out_of_range",
          });
        }
      }

      for (const key of Object.keys(values.params)) {
        if (!allowedKeys.has(key) && !specByKey.has(key)) {
          ctx.addIssue({
            code: "custom",
            path: ["params", key],
            message: "param_invalid_number",
          });
        }
      }

      if (
        values.lat === null ||
        values.lng === null ||
        !Number.isFinite(values.lat) ||
        !Number.isFinite(values.lng)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["lat"],
          message: "location_required",
        });
        return;
      }
      if (!isWithinBounds(values.lat, values.lng, bounds)) {
        ctx.addIssue({
          code: "custom",
          path: ["lat"],
          message: "out_of_bounds",
        });
      }
    });
}

export function toCreatePointInput(
  values: AddPointFormValues,
  specs: readonly ParamSpec[] = STATIC_PARAM_SPECS,
): CreatePointInput {
  if (values.lat === null || values.lng === null) {
    throw new Error("Coordinates are required before creating a point");
  }

  const numericParams: Record<string, number> = {};
  for (const spec of specs) {
    const raw = values.params[spec.key] ?? "";
    const parsed = parseLocaleDecimal(raw);
    if (parsed === null || Number.isNaN(parsed)) {
      throw new Error(`Invalid numeric value for parameter ${spec.key}`);
    }
    numericParams[spec.key] = parsed;
  }

  return {
    name: values.name.trim(),
    lat: values.lat,
    lng: values.lng,
    params: numericParams,
  };
}
