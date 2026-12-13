import { z } from "zod";
import {
  DYNAMIC_PARAM_SPEC,
  PARAMS_SCHEMA,
  PARAMS_SCHEMA_VERSION,
  RAINFALL_RANGE,
  STATIC_PARAM_SPECS,
  StaticParamsSchema,
  type ParamSpec,
  type StaticParams,
} from "@/data/paramsSchema";

export {
  DYNAMIC_PARAM_SPEC,
  PARAMS_SCHEMA,
  PARAMS_SCHEMA_VERSION,
  RAINFALL_RANGE,
  STATIC_PARAM_SPECS,
  StaticParamsSchema,
  type ParamSpec,
  type StaticParams,
};

export const StatusCodeSchema = z.enum(["safe", "warning", "flood", "unknown"]);
export type StatusCode = z.infer<typeof StatusCodeSchema>;

export const IsoUtcDatetimeSchema = z.iso.datetime({ offset: true });

export const ModelInfoSchema = z.object({
  kind: z.enum(["stub", "model"]),
  version: z.string().min(1),
  is_stub: z.boolean(),
});
export type ModelInfo = z.infer<typeof ModelInfoSchema>;

export const LatestPredictionSchema = z.object({
  rainfall_intensity: z.number().nonnegative(),
  overflow_rate_m3s: z.number().nonnegative(),
  status: StatusCodeSchema,
  updated_at: IsoUtcDatetimeSchema,
  model_version: z.string().min(1),
  is_stub: z.boolean(),
});
export type LatestPrediction = z.infer<typeof LatestPredictionSchema>;

export const MonitoringPointSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  params: StaticParamsSchema,
  is_active: z.boolean(),
  is_demo: z.boolean(),
  is_stub: z.boolean(),
  created_at: IsoUtcDatetimeSchema,
  latest: LatestPredictionSchema.optional(),
});
export type MonitoringPoint = z.infer<typeof MonitoringPointSchema>;

export const ReadingSchema = z.object({
  id: z.string().min(1),
  t: IsoUtcDatetimeSchema,
  rainfall_intensity: z.number().nonnegative(),
  overflow_rate_m3s: z.number().nonnegative(),
  status: StatusCodeSchema,
  model_version: z.string().min(1),
  is_stub: z.boolean(),
  source: z.string().min(1),
});
export type Reading = z.infer<typeof ReadingSchema>;

export const SystemMetaSchema = z.object({
  last_worker_run: IsoUtcDatetimeSchema,
  worker_status: z.string().min(1),
  model: ModelInfoSchema,
  params_schema_version: z.string().min(1),
});
export type SystemMeta = z.infer<typeof SystemMetaSchema>;

export const BoundsSchema = z.object({
  south: z.number(),
  north: z.number(),
  west: z.number(),
  east: z.number(),
});
export type Bounds = z.infer<typeof BoundsSchema>;

export const BALI_BOUNDS: Bounds = {
  south: -8.95,
  north: -8.0,
  west: 114.4,
  east: 115.75,
};

export function isWithinBounds(
  lat: number,
  lng: number,
  bounds: Bounds = BALI_BOUNDS,
): boolean {
  return (
    lat >= bounds.south &&
    lat <= bounds.north &&
    lng >= bounds.west &&
    lng <= bounds.east
  );
}

export const RainfallRangeSchema = z.object({
  min: z.number(),
  max: z.number(),
  unit: z.string(),
});
export type RainfallRange = z.infer<typeof RainfallRangeSchema>;

export const ThresholdsConfigSchema = z.object({
  metric: z.string().min(1),
  unit: z.string().min(1),
  warning_from: z.number().nonnegative(),
  flood_from: z.number().nonnegative(),
  provisional: z.boolean().optional(),
});
export type ThresholdsConfig = z.infer<typeof ThresholdsConfigSchema>;

export const ApiMetaSchema = z.object({
  model: ModelInfoSchema,
  params_schema_version: z.string().min(1),
  rainfall_range: RainfallRangeSchema,
  thresholds: ThresholdsConfigSchema,
  bounds: BoundsSchema,
  max_points: z.number().int().positive(),
});
export type ApiMeta = z.infer<typeof ApiMetaSchema>;

export const HistoryRangeSchema = z.enum(["24h", "7d"]);
export type HistoryRange = z.infer<typeof HistoryRangeSchema>;

export const WhatIfPredictRequestSchema = z.object({
  rainfall_intensity: z.number().nonnegative(),
  point_ids: z.array(z.string().min(1)).optional(),
});
export type WhatIfPredictRequest = z.infer<typeof WhatIfPredictRequestSchema>;

export const WhatIfPredictionItemSchema = z.object({
  point_id: z.string().min(1),
  overflow_rate_m3s: z.number().nonnegative(),
  status: StatusCodeSchema,
});
export type WhatIfPredictionItem = z.infer<typeof WhatIfPredictionItemSchema>;

export const WhatIfPredictResponseSchema = z.object({
  rainfall_intensity: z.number().nonnegative(),
  out_of_range: z.boolean(),
  model: ModelInfoSchema,
  computed_at: IsoUtcDatetimeSchema,
  predictions: z.array(WhatIfPredictionItemSchema),
});
export type WhatIfPredictResponse = z.infer<typeof WhatIfPredictResponseSchema>;

export const CreatePointInputSchema = z.object({
  name: z.string().trim().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  params: StaticParamsSchema,
});
export type CreatePointInput = z.infer<typeof CreatePointInputSchema>;

export const CreatePointResponseSchema = z.object({
  id: z.string().min(1),
  point: MonitoringPointSchema,
});
export type CreatePointResponse = z.infer<typeof CreatePointResponseSchema>;

export const ApiErrorCodeSchema = z.enum([
  "validation_error",
  "unauthorized",
  "rate_limited",
  "point_limit_reached",
  "out_of_bounds",
  "out_of_range",
  "internal_error",
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const ApiErrorResponseSchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;
