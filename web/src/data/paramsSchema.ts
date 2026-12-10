import { z } from "zod";
import rawParamsSchema from "../../../shared/params.schema.json";

export const ParamLabelSchema = z.object({
  en: z.string().min(1),
  id: z.string().min(1),
});

export const ParamSpecSchema = z.object({
  key: z.string().min(1),
  label: ParamLabelSchema,
  unit: z.string(),
  min: z.number(),
  max: z.number(),
  step: z.number().positive(),
  origin: z.string().optional(),
  provisional: z.boolean().optional(),
});

export const ParamsSchemaFileSchema = z.object({
  version: z.string().min(1),
  provisional: z.boolean(),
  note: z.string(),
  static: z.array(ParamSpecSchema).min(1),
  dynamic: ParamSpecSchema,
  model_input_order: z.array(z.string().min(1)).min(1),
});

export type ParamSpec = z.infer<typeof ParamSpecSchema>;
export type ParamsSchemaFile = z.infer<typeof ParamsSchemaFileSchema>;

export const PARAMS_SCHEMA: ParamsSchemaFile =
  ParamsSchemaFileSchema.parse(rawParamsSchema);

export const STATIC_PARAM_SPECS: readonly ParamSpec[] = PARAMS_SCHEMA.static;
export const DYNAMIC_PARAM_SPEC: ParamSpec = PARAMS_SCHEMA.dynamic;
export const PARAMS_SCHEMA_VERSION: string = PARAMS_SCHEMA.version;

export const RAINFALL_RANGE = {
  min: DYNAMIC_PARAM_SPEC.min,
  max: DYNAMIC_PARAM_SPEC.max,
  unit: DYNAMIC_PARAM_SPEC.unit,
} as const;

const staticShape: Record<string, z.ZodNumber> = {};
for (const spec of STATIC_PARAM_SPECS) {
  staticShape[spec.key] = z.number().min(spec.min).max(spec.max);
}

export const StaticParamsSchema = z.strictObject(staticShape);
export type StaticParams = z.infer<typeof StaticParamsSchema>;
